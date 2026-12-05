'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { assetUrl, getErrorMessage } from '@/infrastructure/api';
import { useRequireAuth } from '@/features/auth';
import { useSetLessonCompletedMutation } from '@/features/progress';
import { ErrorState, PageSpinner, useToast } from '@/shared/components/feedback';
import { Icon, ProgressBar, Tabs } from '@/shared/components/ui';
import { isAdminRole } from '@/shared/constants/roles';
import { KIND_ICON, fileKind, formatBytes } from '@/shared/lib/files';
import { clock, duration } from '@/shared/lib/format';
import { usePlayerData } from '../hooks/use-player-data';
import { flattenLessons, initialOpenSections, isFinished, nextLessonId, progressFraction, startLessonId } from '../utils/player.utils';
import type { PlayerLesson, PlayerSource } from '../types/player.types';
import { FileViewer, type ViewableFile } from './file-viewer';
import { LessonView } from './lesson-view';

/**
 * The ONE course player. It renders a learner's enrollment (`mode: 'learn'`, progress is saved) or a creator / admin
 * preview of any course (`mode: 'preview'`, nothing is saved, no certificate). Both load the same response shape, so the
 * experience a creator previews is exactly what students see.
 */
export function CoursePlayer({ source }: { source: PlayerSource }) {
  const sp = useSearchParams();
  const toast = useToast();
  const { allowed, user } = useRequireAuth();
  const enrollmentId = source.mode === 'learn' ? source.enrollmentId : '';
  const { data, error, preview } = usePlayerData(source, allowed);
  const [setLessonCompleted] = useSetLessonCompletedMutation();
  const backHref = preview ? (isAdminRole(user?.role) && user?.role !== 'CREATOR' ? '/admin' : '/creator/dashboard') : '/dashboard';
  const backLabel = preview ? (backHref === '/admin' ? 'Admin console' : 'Creator Studio') : 'My learning';

  const [done, setDone] = useState<Set<string>>(new Set());
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [tab, setTab] = useState<'overview' | 'notes' | 'resources'>('overview');
  const [sidebar, setSidebar] = useState(false);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [viewing, setViewing] = useState<ViewableFile | null>(null);

  // Initialise "where am I" once, when the data first arrives (later refetches must not yank the learner to another lesson).
  const initialised = useRef(false);
  useEffect(() => {
    if (!data || initialised.current) return;
    initialised.current = true;
    setDone(new Set(data.completedLessonIds));
    const startId = startLessonId(flattenLessons(data.course.sections), data.completedLessonIds, sp.get('lesson'));
    setCurrentId(startId);
    setOpenSections(initialOpenSections(data.course.sections, startId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const sections = useMemo<any[]>(() => data?.course.sections ?? [], [data]);
  const lessons: PlayerLesson[] = useMemo(() => flattenLessons(sections), [sections]);
  const idx = lessons.findIndex((l) => l.id === currentId);
  const lesson = idx >= 0 ? lessons[idx] : null;
  const progress = progressFraction(done.size, lessons.length);
  const finished = isFinished(done.size, lessons.length);

  const select = useCallback((id: string) => {
    setCurrentId(id);
    setSidebar(false);
    setTab('overview');
    const url = new URL(window.location.href);
    url.searchParams.set('lesson', id);
    window.history.replaceState(null, '', url);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const setCompleted = useCallback(async (lessonId: string, completed: boolean, advance = false) => {
    if (preview) { // a preview never records progress — "Next" just moves on
      const next = nextLessonId(lessons, lessonId); if (completed && advance && next) select(next);
      return;
    }
    const prev = new Set(done);
    const optimistic = new Set(done);
    if (completed) optimistic.add(lessonId);
    else optimistic.delete(lessonId);
    setDone(optimistic);
    setSaving(true);
    try {
      const res = await setLessonCompleted({ enrollmentId, lessonId, completed }).unwrap();
      setDone(new Set(res.completedLessonIds));
      if (completed && res.status === 'COMPLETED' && res.completedLessonIds.length === lessons.length) toast.success('Course completed — congratulations! 🎉');
      if (completed && advance) {
        const i = lessons.findIndex((l) => l.id === lessonId);
        if (lessons[i + 1]) select(lessons[i + 1].id);
      }
    } catch (e) {
      setDone(prev);
      toast.error(getErrorMessage(e));
    } finally { setSaving(false); }
  }, [done, enrollmentId, lessons, preview, select, setLessonCompleted, toast]);

  if (!allowed) return <PageSpinner />;
  if (error) return <div className="container-x py-10"><ErrorState message={error} /><Link href={backHref} className="btn-dark mt-4">Back to {backLabel}</Link></div>;
  if (!data) return <PageSpinner />;

  const course = data.course;
  // resources attached to the current lesson + course-wide ones
  const visibleResources: any[] = (course.resources ?? []).filter((r: any) => !r.lessonId || r.lessonId === lesson?.id);
  const isDone = lesson ? done.has(lesson.id) : false;

  const sidebarEl = (
    <div className="bg-white h-full overflow-y-auto">
      <div className="px-4 py-3 border-b border-border flex items-center justify-between sticky top-0 bg-white z-10">
        <h2 className="font-bold">Course content</h2>
        <button className="lg:hidden" onClick={() => setSidebar(false)} aria-label="Close"><Icon name="close" /></button>
      </div>
      {sections.map((s, si) => {
        const sd = s.lessons.filter((l: PlayerLesson) => done.has(l.id)).length;
        const isOpen = openSections[s.id];
        return (
          <div key={s.id} className="border-b border-border">
            <button onClick={() => setOpenSections({ ...openSections, [s.id]: !isOpen })} className="w-full text-left px-4 py-3 bg-surface hover:bg-gray-100 flex items-start gap-2" aria-expanded={!!isOpen}>
              <div className="flex-1 min-w-0">
                <p className="font-bold text-sm">Section {si + 1}: {s.title}</p>
                <p className="text-xs text-ink-muted mt-0.5">{sd}/{s.lessons.length}</p>
              </div>
              <Icon name={isOpen ? 'up' : 'down'} size={16} className="mt-1" />
            </button>
            {isOpen && s.lessons.map((l: PlayerLesson) => (
              <div key={l.id} className={`flex items-start gap-3 px-4 py-3 text-sm ${l.id === currentId ? 'bg-primary-soft' : 'hover:bg-surface'}`}>
                {!preview && (
                  <input
                    type="checkbox"
                    checked={done.has(l.id)}
                    onChange={(e) => setCompleted(l.id, e.target.checked)}
                    aria-label={`Mark "${l.title}" complete`}
                    className="mt-1 w-4 h-4 accent-[#0f766e] shrink-0"
                  />
                )}
                <button onClick={() => select(l.id)} className="text-left flex-1 min-w-0">
                  <p className={l.id === currentId ? 'font-bold' : ''}>{l.title}{preview && l.isPublished === false && <span className="ml-2 text-[10px] font-bold uppercase bg-amber-100 text-amber-900 px-1.5 py-0.5">Unpublished</span>}</p>
                  <p className="text-xs text-ink-muted mt-0.5 flex items-center gap-1"><Icon name={l.videoUrl ? 'video' : 'file'} size={12} />{l.durationSeconds ? clock(l.durationSeconds) : l.videoUrl ? 'Video' : 'Reading'}</p>
                </button>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="flex flex-col min-h-[calc(100vh-72px)]">
      {preview && (
        <div role="status" className="bg-amber-100 text-amber-900 text-sm px-4 sm:px-6 py-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <Icon name="eye" size={16} /><b>Preview mode</b>
          <span>You&apos;re seeing this course as students will — progress is not saved{data?.course?.status && data.course.status !== 'PUBLISHED' ? `, and it is not published yet (${String(data.course.status).toLowerCase().replace('_', ' ')})` : ''}.</span>
        </div>
      )}
      {/* Course bar */}
      <div className="bg-ink text-white">
        <div className="px-4 sm:px-6 h-14 flex items-center gap-4">
          <Link href={backHref} className="flex items-center gap-1 text-sm hover:text-white/80 shrink-0"><Icon name="left" size={16} /><span className="hidden sm:inline">{backLabel}</span></Link>
          <span className="w-px h-6 bg-white/20" />
          <Link href={`/courses/${course.slug}`} className="font-bold truncate hover:underline flex-1">{course.title}</Link>
          {!preview && (
            <div className="hidden sm:flex items-center gap-3 w-56 shrink-0">
              <ProgressBar value={progress} className="flex-1 !bg-white/25" />
              <span className="text-xs font-bold w-10 text-right">{Math.round(progress * 100)}%</span>
            </div>
          )}
          <button className="lg:hidden btn bg-white text-ink px-3 py-1.5" onClick={() => setSidebar(true)}><Icon name="menu" size={16} /> Content</button>
        </div>
      </div>

      <div className="flex-1 lg:grid lg:grid-cols-[1fr_360px]">
        <div className="min-w-0">
          {lesson ? <LessonView lesson={lesson} key={lesson.id} onEnded={() => !isDone && !preview && setCompleted(lesson.id, true)} /> : (
            <div className="aspect-video bg-ink text-white flex items-center justify-center">This course has no lessons yet.</div>
          )}

          <div className="px-4 sm:px-8 py-6 max-w-4xl">
            {finished && !preview && (
              <div className="border border-green-300 bg-green-50 text-green-900 p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
                <span className="flex items-center gap-2 font-bold"><Icon name="award" /> You completed this course!</span>
                <span className="flex gap-2">
                  <Link href={`/certificate/${enrollmentId}`} className="btn-primary">Get certificate</Link>
                  <Link href={`/courses/${course.slug}#reviews`} className="btn-outline">Leave a review</Link>
                </span>
              </div>
            )}

            {lesson && (
              <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                <h1 className="text-2xl font-bold">{lesson.title}</h1>
                <div className="flex items-center gap-2">
                  <button disabled={idx <= 0} onClick={() => select(lessons[idx - 1].id)} className="btn-outline" aria-label="Previous lesson"><Icon name="left" size={16} /><span className="hidden sm:inline">Previous</span></button>
                  {!preview && (
                    <button onClick={() => setCompleted(lesson.id, !isDone)} disabled={saving} className={isDone ? 'btn-outline border-success text-success' : 'btn-outline'}>
                      <Icon name="checkCircle" size={16} /> {isDone ? 'Completed' : 'Mark complete'}
                    </button>
                  )}
                  {idx < lessons.length - 1 && (
                    <button onClick={() => isDone ? select(lessons[idx + 1].id) : setCompleted(lesson.id, true, true)} className="btn-primary">Next<Icon name="right" size={16} /></button>
                  )}
                </div>
              </div>
            )}

            <Tabs value={tab} onChange={setTab} tabs={[{ id: 'overview', label: 'Overview' }, { id: 'notes', label: 'Lesson notes' }, { id: 'resources', label: 'Resources', count: visibleResources.length }]} />
            <div className="py-6">
              {tab === 'overview' && (
                <div className="space-y-4">
                  <p className="whitespace-pre-line text-ink-soft leading-relaxed">{course.description}</p>
                  <dl className="grid sm:grid-cols-3 gap-4 text-sm pt-2">
                    <div><dt className="text-ink-muted">Lessons</dt><dd className="font-bold">{lessons.length}</dd></div>
                    <div><dt className="text-ink-muted">Total length</dt><dd className="font-bold">{duration(lessons.reduce((a, l) => a + l.durationSeconds, 0)) || '—'}</dd></div>
                    <div><dt className="text-ink-muted">Instructor</dt><dd className="font-bold">{[course.creator?.firstName, course.creator?.lastName].filter(Boolean).join(' ')}</dd></div>
                  </dl>
                </div>
              )}
              {tab === 'notes' && (lesson?.content ? <p className="whitespace-pre-line text-ink-soft leading-relaxed">{lesson.content}</p> : <p className="text-ink-muted">No written notes for this lesson.</p>)}
              {tab === 'resources' && (
                visibleResources.length ? (
                  <ul className="divide-y divide-border border border-border">
                    {visibleResources.map((r: any) => (
                      <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                        <Icon name={KIND_ICON[fileKind(r.fileName ?? r.title, r.mimeType)]} size={18} className="text-ink-muted shrink-0" />
                        <div className="flex-1 min-w-[160px]">
                          <p className="font-bold text-sm">{r.title}</p>
                          {r.description && <p className="text-xs text-ink-soft mt-0.5">{r.description}</p>}
                          <p className="text-xs text-ink-muted mt-0.5">{r.lessonId ? 'This lesson' : 'Whole course'}{r.fileName ? ` • ${r.fileName}` : ''}{r.sizeBytes ? ` • ${formatBytes(r.sizeBytes)}` : ''}</p>
                        </div>
                        <button onClick={() => setViewing({ name: r.fileName ?? r.title, mimeType: r.mimeType, sizeBytes: r.sizeBytes, previewUrl: r.previewUrl, downloadUrl: r.downloadUrl })} className="btn-outline py-1.5"><Icon name="eye" size={15} />Preview</button>
                        <a href={assetUrl(r.previewUrl) ?? r.previewUrl} target="_blank" rel="noreferrer" className="btn-ghost py-1.5">New tab</a>
                        <a href={assetUrl(r.downloadUrl) ?? r.downloadUrl} download={r.fileName ?? r.title} className="btn-primary py-1.5"><Icon name="download" size={15} />Download</a>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-ink-muted">No downloadable resources for this lesson.</p>
              )}
            </div>
          </div>
        </div>

        <aside className="hidden lg:block border-l border-border sticky top-[72px] self-start h-[calc(100vh-72px-56px)]">{sidebarEl}</aside>
      </div>

      <FileViewer file={viewing} onClose={() => setViewing(null)} />

      {sidebar && (
        <div className="fixed inset-0 z-[80] lg:hidden">
          <div className="absolute inset-0 bg-ink/60" onClick={() => setSidebar(false)} />
          <div className="absolute right-0 top-0 bottom-0 w-[340px] max-w-[90vw]">{sidebarEl}</div>
        </div>
      )}
    </div>
  );
}

