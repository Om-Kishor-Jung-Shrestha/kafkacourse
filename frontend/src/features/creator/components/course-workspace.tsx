'use client';
import { useHydrated } from '@/shared/hooks/use-hydrated';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getErrorMessage, uploadWithProgress } from '@/infrastructure/api';
import { useCreateCourseMutation, useGetCourseReadinessQuery, useGetMyCoursesQuery, useSubmitCourseMutation, useUpdateCourseMutation, useRefreshCourse } from '@/features/courses';

import { useGetCourseResourcesQuery, ResourceManager } from '@/features/lessons';

import { PageSpinner, useToast } from '@/shared/components/feedback';
import { Breadcrumb, Icon, ProgressBar, Spinner, StatusBadge } from '@/shared/components/ui';
import { CATEGORIES, LEVELS, duration, labelize, money } from '@/shared/lib/format';
import { CourseBasicsSchema } from '@/features/courses';
import { firstError } from '@/shared/lib/validators';
import { PromoLinkSchema } from '../schemas/promo-link.schema';
import type { UploadStage } from '../types/creator.types';
import { DynamicList } from './dynamic-list';
import { UploadField } from './upload-field';
import { VideoContentTab } from './video-content-tab';
import { EMPTY, TABS, fromCourse, toPayload, type Form, type Issue, type TabId } from '../utils/course-form';

/**
 * Creator Studio: a structured course-creation workspace. One tab per concern; all tabs share ONE form state so nothing
 * is lost when switching. "Save as draft" persists any time; drafts also autosave. Publishing is gated by the
 * server's readiness rules (re-validated on submit).
 */
export function CourseWorkspace({ courseId }: { courseId?: string }) {
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<TabId>('basic');
  const [form, setForm] = useState<Form>(EMPTY);
  const [saved, setSaved] = useState(JSON.stringify(EMPTY));
  const [showErrors, setShowErrors] = useState(false);
  const [tagText, setTagText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const hydrated = useHydrated();
  const [saving, setSaving] = useState(false);

  // Server state (RTK Query): the creator's course (with sections → lessons), its resources and the readiness checklist.
  const refresh = useRefreshCourse();
  const mine = useGetMyCoursesQuery(undefined, { skip: !courseId });
  const course: any = courseId ? mine.data?.find((x) => x.id === courseId) ?? null : null;
  const loading = !!courseId && mine.isLoading;
  const missing = !!courseId && mine.isSuccess && !course;
  const resourcesQ = useGetCourseResourcesQuery(courseId ?? '', { skip: !courseId });
  const resources = resourcesQ.data ?? [];
  const readinessQ = useGetCourseReadinessQuery(courseId ?? '', { skip: !courseId });
  const issues = useMemo<Issue[]>(() => (readinessQ.data?.issues as Issue[] | undefined) ?? [], [readinessQ.data]);
  const warnings: Issue[] = ((readinessQ.data as any)?.warnings as Issue[] | undefined) ?? [];
  const ready = !!readinessQ.data?.ready;
  const [createCourse] = useCreateCourseMutation();
  const [updateCourse] = useUpdateCourseMutation();
  const [submitCourse] = useSubmitCourseMutation();

  // Files picked BEFORE the draft exists. They are held in memory and uploaded automatically right after the draft is created.
  const [pendingThumb, setPendingThumb] = useState<File | null>(null);
  const [pendingPromo, setPendingPromo] = useState<File | null>(null);
  const [pendingThumbUrl, setPendingThumbUrl] = useState<string | null>(null);
  const [uploadStage, setUploadStage] = useState<UploadStage | null>(null);
  const loadedForm = useRef(false);

  useEffect(() => {
    if (!pendingThumb) { setPendingThumbUrl(null); return; }
    const url = URL.createObjectURL(pendingThumb);
    setPendingThumbUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingThumb]);

  const dirty = JSON.stringify(form) !== saved;
  const editable = !course || course.status === 'DRAFT' || course.status === 'REJECTED';
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  // Initialise the form ONCE from the loaded course; later refreshes must not overwrite what the creator is typing.
  useEffect(() => {
    if (course && !loadedForm.current) { const f = fromCourse(course); setForm(f); setSaved(JSON.stringify(f)); loadedForm.current = true; }
  }, [course]);

  // Warn before leaving with unsaved changes
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const save = useCallback(async (silent = false): Promise<boolean> => {
    const basicsProblem = await firstError(CourseBasicsSchema, { title: form.title.trim(), price: form.price.trim() });
    if (basicsProblem) { if (!silent) toast.error(basicsProblem); setTab('basic'); return false; }
    const linkProblem = await firstError(PromoLinkSchema, { promoVideoUrl: form.promoVideoUrl.trim() });
    if (linkProblem) { if (!silent) toast.error(linkProblem); setTab('video'); return false; }
    setSaving(true);
    try {
      if (!courseId) {
        const created: any = await createCourse(toPayload(form)).unwrap();
        toast.success('Draft created');
        // Upload whatever was picked before the draft existed, then open the saved course.
        const failed: string[] = [];
        if (pendingThumb) {
          setUploadStage({ label: 'Uploading thumbnail…', progress: 0 });
          try { await uploadWithProgress(`/api/courses/${created.id}/thumbnail`, pendingThumb, { onProgress: (p) => setUploadStage({ label: 'Uploading thumbnail…', progress: p }) }); }
          catch (e) { failed.push(`thumbnail (${getErrorMessage(e)})`); }
        }
        if (pendingPromo) {
          setUploadStage({ label: 'Uploading intro video…', progress: 0 });
          try { await uploadWithProgress(`/api/courses/${created.id}/promo-video`, pendingPromo, { onProgress: (p) => setUploadStage({ label: 'Uploading intro video…', progress: p }) }); }
          catch (e) { failed.push(`intro video (${getErrorMessage(e)})`); }
        }
        setUploadStage(null);
        if (failed.length) toast.error(`Draft saved, but the ${failed.join(' and the ')} could not be uploaded. Re-upload from the course editor.`);
        else if (pendingThumb || pendingPromo) toast.success('Uploads attached to your draft');
        setPendingThumb(null); setPendingPromo(null);
        router.replace(`/creator/courses/${created.id}/manage`);
        return true;
      }
      await updateCourse({ id: courseId, body: toPayload(form) }).unwrap();
      setSaved(JSON.stringify(form));
      if (!silent) toast.success('Draft saved');
      return true;
    } catch (e) { toast.error(getErrorMessage(e)); return false; } finally { setSaving(false); }
  }, [form, courseId, createCourse, updateCourse, router, toast, pendingThumb, pendingPromo]);

  // Autosave drafts (never auto-edit a live/pending course)
  useEffect(() => {
    if (!courseId || !dirty || !editable) return;
    const t = setTimeout(() => void save(true), 5000);
    return () => clearTimeout(t);
  }, [form, courseId, dirty, editable, save]);

  const issuesByTab = useMemo(() => {
    const m: Record<string, Issue[]> = {};
    for (const i of issues) (m[i.tab] ??= []).push(i);
    return m;
  }, [issues]);
  const fieldError = (field: string) => (showErrors ? issues.find((i) => i.field === field)?.message : undefined);

  async function submit() {
    setShowErrors(true);
    if (dirty && !(await save(true))) return;
    setSubmitting(true);
    try {
      await submitCourse(courseId!).unwrap();
      toast.success('Submitted for review — you’ll be notified when it’s approved.');
      router.push('/creator/dashboard');
    } catch (e) { toast.error(getErrorMessage(e)); readinessQ.refetch(); } finally { setSubmitting(false); }
  }

  if (missing) return <div className="container-x py-16"><p className="font-bold">Course not found.</p><Link href="/creator/dashboard" className="btn-dark mt-4">Back to Creator Studio</Link></div>;
  if (loading) return <PageSpinner />;

  const sections: any[] = course?.sections ?? [];
  const lessonCount = sections.reduce((a, s) => a + s.lessons.length, 0);
  const totalSeconds = sections.reduce((a, s) => a + s.lessons.reduce((b: number, l: any) => b + l.durationSeconds, 0), 0);

  return (
    <div className="container-x py-8">
      {uploadStage && (
        <div role="status" aria-live="polite" className="mb-6 border border-primary/40 bg-primary-soft p-4">
          <p className="font-bold mb-2 flex items-center gap-2"><Spinner size={16} />{uploadStage.label}</p>
          <ProgressBar value={uploadStage.progress} />
          <p className="text-xs text-ink-muted mt-2">{Math.round(uploadStage.progress * 100)}% — please keep this tab open.</p>
        </div>
      )}
      <div className="text-primary mb-4"><Breadcrumb items={[{ label: 'Creator Studio', href: '/creator/dashboard' }, { label: courseId ? 'Edit course' : 'New course' }]} /></div>

      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold tracking-tight truncate">{form.title.trim() || 'New course'}</h1>
          <div className="flex flex-wrap items-center gap-3 mt-2 text-sm text-ink-muted">
            {course && <StatusBadge status={course.status} />}
            <span aria-live="polite">{saving ? <span className="inline-flex items-center gap-1.5"><Spinner size={12} />Saving…</span> : dirty ? <span className="text-amber-700 font-bold">Unsaved changes</span> : courseId ? 'All changes saved' : 'Not saved yet'}</span>
            {lessonCount > 0 && <span>{sections.length} sections • {lessonCount} lessons{totalSeconds > 0 && ` • ${duration(totalSeconds)}`}</span>}
          </div>
        </div>
        <div className="flex gap-2">
          {course && <Link href={`/preview/${course.id}`} className="btn-outline"><Icon name="play" size={16} />Preview course</Link>}
          <button onClick={() => save()} disabled={saving || !hydrated || (!dirty && !!courseId)} className="btn-dark">{courseId ? 'Save draft' : 'Create draft'}</button>
        </div>
      </div>

      {course?.status === 'REJECTED' && course.rejectionReason && <p className="mb-4 text-sm text-error bg-red-50 border border-red-200 p-3 flex gap-2"><Icon name="alert" size={16} className="mt-0.5 shrink-0" />Rejected: {course.rejectionReason}. Fix the points and resubmit.</p>}
      {course?.status === 'PENDING_REVIEW' && <p className="mb-4 text-sm text-amber-900 bg-amber-50 border border-amber-200 p-3">This course is in review. Edits are not auto-saved while it is under review — use “Save draft” to apply them.</p>}
      {course?.status === 'PUBLISHED' && <p className="mb-4 text-sm text-sky-900 bg-sky-50 border border-sky-200 p-3">This course is live. Saved changes are visible to learners immediately.</p>}

      {/* Tab bar */}
      <div role="tablist" aria-label="Course sections" className="flex gap-1 overflow-x-auto no-scrollbar border-b border-border mb-8">
        {TABS.map((t, i) => {
          const n = issuesByTab[t.id]?.length ?? 0;
          return (
            <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`shrink-0 flex items-center gap-2 px-4 py-3 text-sm whitespace-nowrap border-b-2 -mb-px transition-colors ${tab === t.id ? 'border-ink font-bold text-ink' : 'border-transparent text-ink-muted hover:text-ink'}`}>
              <span className={`w-5 h-5 text-[11px] font-bold inline-flex items-center justify-center rounded-full ${tab === t.id ? 'bg-ink text-white' : 'bg-gray-200'}`}>{i + 1}</span>
              {t.label}
              {courseId && t.id !== 'review' && n > 0 && <span className="min-w-[18px] h-[18px] px-1 bg-amber-500 text-white text-[10px] font-bold rounded-full inline-flex items-center justify-center" title={`${n} item${n > 1 ? 's' : ''} to complete`}>{n}</span>}
              {courseId && t.id === 'review' && ready && <Icon name="checkCircle" size={15} className="text-success" />}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" className="max-w-4xl">
        {tab === 'basic' && (
          <div className="space-y-6">
            <div><label htmlFor="title" className="label">Course title *</label><input id="title" value={form.title} onChange={(e) => set({ title: e.target.value })} maxLength={200} placeholder="e.g. Modern React from Scratch" className="input" />{fieldError('title') && <p role="alert" className="text-xs text-error mt-1">{fieldError('title')}</p>}<p className="text-xs text-ink-muted mt-1">{form.title.length}/200</p></div>
            <div><label htmlFor="sub" className="label">Short description *</label><input id="sub" value={form.subtitle} onChange={(e) => set({ subtitle: e.target.value })} maxLength={200} placeholder="One sentence that sells the course" className="input" />{fieldError('subtitle') && <p role="alert" className="text-xs text-error mt-1">{fieldError('subtitle')}</p>}</div>
            <div><label htmlFor="desc" className="label">Detailed description *</label><textarea id="desc" value={form.description} onChange={(e) => set({ description: e.target.value })} rows={8} maxLength={5000} placeholder="What will students learn? Who is it for? How is it taught?" className="input" />{fieldError('description') && <p role="alert" className="text-xs text-error mt-1">{fieldError('description')}</p>}<p className="text-xs text-ink-muted mt-1">{form.description.length}/5000</p></div>
            <div className="grid sm:grid-cols-2 gap-5">
              <div><label htmlFor="cat" className="label">Category *</label><select id="cat" value={form.category} onChange={(e) => set({ category: e.target.value })} className="input">{CATEGORIES.map((c) => <option key={c} value={c}>{labelize(c)}</option>)}</select></div>
              <div><label htmlFor="subcat" className="label">Subcategory</label><input id="subcat" value={form.subcategory} onChange={(e) => set({ subcategory: e.target.value })} maxLength={80} placeholder="e.g. Web development" className="input" /></div>
              <div><label htmlFor="lvl" className="label">Level *</label><select id="lvl" value={form.level} onChange={(e) => set({ level: e.target.value })} className="input">{Object.entries(LEVELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              <div><label htmlFor="lang" className="label">Language *</label><select id="lang" value={form.language} onChange={(e) => set({ language: e.target.value })} className="input">{[['en', 'English'], ['ne', 'Nepali'], ['hi', 'Hindi'], ['es', 'Spanish'], ['fr', 'French']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
              <div><label htmlFor="price" className="label">Price (USD)</label><div className="relative"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted">$</span><input id="price" type="number" min={0} step="0.01" value={form.price} onChange={(e) => set({ price: e.target.value })} className="input pl-7" /></div><p className="text-xs text-ink-muted mt-1">{Number(form.price) === 0 ? 'This course will be free.' : `Learners pay ${money(Math.round(Number(form.price) * 100))}.`}</p></div>
              <div><label htmlFor="dur" className="label">Estimated duration (minutes)</label><input id="dur" type="number" min={0} value={form.estimatedMinutes} onChange={(e) => set({ estimatedMinutes: e.target.value })} placeholder={totalSeconds ? `${Math.round(totalSeconds / 60)} (from your lessons)` : ''} className="input" /></div>
            </div>
            <div>
              <label htmlFor="tags" className="label">Tags</label>
              <div className="flex flex-wrap gap-2 mb-2">{form.tags.map((t) => <span key={t} className="inline-flex items-center gap-1 bg-primary-soft text-primary text-xs font-bold px-2 py-1">{t}<button type="button" onClick={() => set({ tags: form.tags.filter((x) => x !== t) })} aria-label={`Remove ${t}`}><Icon name="close" size={12} /></button></span>)}</div>
              <input id="tags" value={tagText} onChange={(e) => setTagText(e.target.value)} onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ',') && tagText.trim()) { e.preventDefault(); const t = tagText.trim().toLowerCase(); if (!form.tags.includes(t)) set({ tags: [...form.tags, t] }); setTagText(''); } }} onBlur={() => { const t = tagText.trim().toLowerCase(); if (t && !form.tags.includes(t)) set({ tags: [...form.tags, t] }); setTagText(''); }} placeholder="Type a tag and press Enter" className="input" />
              <p className="text-xs text-ink-muted mt-1">Tags power search and recommendations.</p>
            </div>
            <UploadField
              kind="image" label="Course thumbnail *" accept="image/png,image/jpeg,image/webp" maxBytes={10 * 1024 * 1024}
              hint={courseId ? '16:9 works best. PNG, JPEG or WEBP, up to 10 MB.' : '16:9 works best. PNG, JPEG or WEBP, up to 10 MB. Uploaded automatically when you create the draft.'}
              current={courseId ? (course?.thumbnailUrl ? { url: course.thumbnailUrl } : null) : pendingThumb ? { url: pendingThumbUrl, name: pendingThumb.name, sizeBytes: pendingThumb.size } : null}
              onUpload={async (file, onProgress) => {
                if (!courseId) { setPendingThumb(file); onProgress(1); toast.success('Thumbnail ready — it will upload when you create the draft'); return; }
                await uploadWithProgress(`/api/courses/${courseId}/thumbnail`, file, { onProgress }); toast.success('Thumbnail updated'); refresh();
              }}
              onRemove={!courseId && pendingThumb ? async () => setPendingThumb(null) : undefined}
            />
            {fieldError('thumbnail') && <p role="alert" className="text-xs text-error -mt-4">{fieldError('thumbnail')}</p>}
          </div>
        )}

        {tab === 'prerequisites' && (
          <DynamicList label="Prerequisites" hint="What should learners already know before starting? Leave empty if nothing is required." items={form.prerequisites} onChange={(v) => set({ prerequisites: v })} placeholder="e.g. Basic JavaScript" addLabel="Add prerequisite" />
        )}

        {tab === 'objectives' && (
          <div className="space-y-10">
            <DynamicList label="Learning objectives *" hint="What will learners be able to do after the course? Shown as the “What you’ll learn” checklist." items={form.learningOutcomes} onChange={(v) => set({ learningOutcomes: v })} placeholder="e.g. Build and deploy a REST API" addLabel="Add objective" error={fieldError('learningOutcomes')} />
            <DynamicList label="Benefits" hint="Practical benefits, skills gained, real-world applications." items={form.benefits} onChange={(v) => set({ benefits: v })} placeholder="e.g. A portfolio project you can show employers" addLabel="Add benefit" />
          </div>
        )}

        {tab === 'requirements' && (
          <DynamicList label="Requirements" hint="Tools, hardware or software learners need (a computer, an account, a specific app…)." items={form.requirements} onChange={(v) => set({ requirements: v })} placeholder="e.g. A computer with internet access" addLabel="Add requirement" />
        )}

        {tab === 'video' && (
          <VideoContentTab
            courseId={courseId} course={course} form={form} set={set} saving={saving} onCreateDraft={() => save()}
            pendingPromo={pendingPromo} onPendingPromoChange={setPendingPromo}
            sections={sections} resources={resources} issues={issuesByTab.video ?? []} showErrors={showErrors} onChanged={refresh}
          />
        )}

        {tab === 'resources' && (
          !courseId ? (
            <div className="border border-dashed border-border p-8 text-center"><p className="font-bold">Save your draft to attach resources</p><button onClick={() => save()} disabled={saving} className="btn-primary mt-4">Create draft</button></div>
          ) : (
            <div className="space-y-8">
              <section>
                <h2 className="text-xl font-bold mb-1">Course resources</h2>
                <p className="text-sm text-ink-muted mb-4">Supplementary files for the whole course: PDFs, PowerPoint, Word, Excel, ZIP, images… Learners can preview, open in a new tab and download them.</p>
                <ResourceManager courseId={courseId} resources={resources.filter((r) => !r.lessonId)} onChanged={refresh} />
              </section>
              {resources.some((r) => r.lessonId) && (
                <section>
                  <h3 className="font-bold mb-2">Attached to lessons</h3>
                  <ul className="border border-border divide-y divide-border text-sm">
                    {resources.filter((r) => r.lessonId).map((r) => {
                      const l = sections.flatMap((s) => s.lessons).find((x: any) => x.id === r.lessonId);
                      return <li key={r.id} className="px-4 py-2.5 flex gap-3"><Icon name="file" size={15} className="text-ink-muted mt-0.5" /><span className="flex-1"><b>{r.title}</b><span className="text-ink-muted"> — {l?.title ?? 'lesson'}</span></span></li>;
                    })}
                  </ul>
                  <p className="text-xs text-ink-muted mt-2">Manage lesson resources from the lesson editor in the Video Content tab.</p>
                </section>
              )}
            </div>
          )
        )}

        {tab === 'review' && (
          !courseId ? (
            <div className="border border-dashed border-border p-8 text-center"><p className="font-bold">Create a draft first</p><button onClick={() => save()} disabled={saving} className="btn-primary mt-4">Create draft</button></div>
          ) : (
            <div className="space-y-8">
              <div className={`p-4 border ${ready ? 'border-green-300 bg-green-50 text-green-900' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>
                <p className="font-bold flex items-center gap-2"><Icon name={ready ? 'checkCircle' : 'alert'} size={18} />{ready ? 'Your course is ready to submit for review.' : `${issues.length} thing${issues.length === 1 ? '' : 's'} to complete before you can submit.`}</p>
              </div>

              {issues.length > 0 && (
                <ul className="border border-border divide-y divide-border">
                  {issues.map((i, k) => <li key={k} className="flex items-center gap-3 px-4 py-3 text-sm"><Icon name="alert" size={15} className="text-error shrink-0" /><span className="flex-1">{i.message}</span><button onClick={() => { setShowErrors(true); setTab(i.tab); }} className="text-primary font-bold hover:underline shrink-0">Fix → {TABS.find((t) => t.id === i.tab)?.label}</button></li>)}
                </ul>
              )}
              {warnings.length > 0 && (
                <ul className="text-sm text-ink-muted space-y-1.5">{warnings.map((w, k) => <li key={k} className="flex gap-2"><Icon name="info" size={15} className="shrink-0 mt-0.5" />{w.message}</li>)}</ul>
              )}

              <div className="grid sm:grid-cols-2 gap-4">
                {[
                  ['Basic information', `${form.title || '—'} • ${labelize(form.category)} • ${LEVELS[form.level]} • ${money(Math.round((Number(form.price) || 0) * 100))}`, 'basic'],
                  ['Prerequisites', `${form.prerequisites.filter(Boolean).length} listed`, 'prerequisites'],
                  ['Objectives & benefits', `${form.learningOutcomes.filter(Boolean).length} objectives • ${form.benefits.filter(Boolean).length} benefits`, 'objectives'],
                  ['Requirements', `${form.requirements.filter(Boolean).length} listed`, 'requirements'],
                  ['Video content', `${sections.length} sections • ${lessonCount} lessons${course?.promoVideoAsset || form.promoVideoUrl ? ' • intro video' : ''}`, 'video'],
                  ['Learning resources', `${resources.length} file${resources.length === 1 ? '' : 's'}`, 'resources'],
                ].map(([title, text, id]) => (
                  <button key={id} onClick={() => setTab(id as TabId)} className="card p-4 text-left hover:shadow-card transition-shadow">
                    <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">{title}</p>
                    <p className="text-sm mt-1 line-clamp-2">{text}</p>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                <button onClick={() => save()} disabled={saving || !dirty} className="btn-outline">Save as draft</button>
                {course && <Link href={`/preview/${course.id}`} className="btn-outline"><Icon name="play" size={16} />Preview course</Link>}
                {course && <Link href={`/courses/${course.slug}`} target="_blank" className="btn-outline"><Icon name="eye" size={16} />Preview course page</Link>}
                {editable && <button onClick={submit} disabled={!ready || submitting || saving} className="btn-primary px-6">{submitting ? <Spinner size={18} /> : course?.status === 'REJECTED' ? 'Resubmit for review' : 'Submit for review'}</button>}
              </div>
              <p className="text-xs text-ink-muted">Submitting sends the course to an admin for approval; it goes live once approved. The same checks run again on the server when you submit.</p>
            </div>
          )
        )}
      </div>
    </div>
  );
}
