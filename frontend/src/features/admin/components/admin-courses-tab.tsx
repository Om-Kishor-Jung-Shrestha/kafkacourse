'use client';
import Link from 'next/link';
import { useState } from 'react';
import { getErrorMessage } from '@/infrastructure/api';
import { firstError } from '@/shared/lib/validators';
import { RejectCourseSchema } from '../schemas/reject-course.schema';
import { useApproveCourseMutation, useGetAdminCoursesQuery, useGetPendingCoursesQuery, useRejectCourseMutation, courseStatusInfo, CourseThumb } from '@/features/courses';


import { EmptyState, ErrorState, PageSpinner, useToast } from '@/shared/components/feedback';
import { Badge, Icon, Modal, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui';
import { duration, fullName, labelize, money, shortDate } from '@/shared/lib/format';

type View = 'review' | 'all';

/** Staff course management: the approval queue AND every course in the platform (any status), each previewable in the player. */
export function AdminCoursesTab() {
  const toast = useToast();
  const [view, setView] = useState<View>('review');
  const [reject, setReject] = useState<any>(null);
  const [reason, setReason] = useState('');
  const pendingQ = useGetPendingCoursesQuery();
  const allQ = useGetAdminCoursesQuery(undefined, { skip: view !== 'all' });
  const [approveCourse] = useApproveCourseMutation();
  const [rejectCourse] = useRejectCourseMutation();
  const pending = pendingQ.data ?? [];

  async function act(fn: () => Promise<unknown>, ok: string) {
    try { await fn(); toast.success(ok); } catch (e) { toast.error(getErrorMessage(e)); }
  }

  return (
    <div>
      <div role="tablist" aria-label="Course view" className="inline-grid grid-cols-2 gap-1 bg-gray-100 p-1 rounded-lg mb-6">
        {([['review', `Awaiting review (${pending.length})`], ['all', 'All courses']] as [View, string][]).map(([v, label]) => (
          <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`px-4 py-1.5 text-sm rounded-md ${view === v ? 'bg-white shadow-sm font-bold' : 'text-ink-muted'}`}>{label}</button>
        ))}
      </div>

      {view === 'review' && (
        pendingQ.isLoading ? <PageSpinner /> : pendingQ.error ? <ErrorState message={getErrorMessage(pendingQ.error)} onRetry={() => pendingQ.refetch()} /> :
        pending.length === 0 ? <EmptyState icon="checkCircle" title="Nothing to review" text="New submissions will appear here." /> : (
            <div className="space-y-4">
              {pending.map((c) => {
                const lessons = c.sections?.flatMap((s: any) => s.lessons) ?? [];
                return (
                  <div key={c.id} className="card p-4 flex flex-wrap gap-4">
                    <div className="w-44 aspect-video overflow-hidden bg-gray-100 shrink-0"><CourseThumb course={c} /></div>
                    <div className="flex-1 min-w-[240px]">
                      <p className="font-bold text-lg">{c.title}</p>
                      <p className="text-sm text-ink-muted">by {fullName(c.creator)} ({c.creator?.email}) • {money(c.priceCents)} • {labelize(c.category)}</p>
                      <p className="text-sm mt-2 line-clamp-2 text-ink-soft">{c.description}</p>
                      <p className="text-xs text-ink-muted mt-2">{c.sections?.length ?? 0} sections • {lessons.length} lessons • {lessons.filter((l: any) => l.videoUrl).length} with video • {duration(lessons.reduce((a: number, l: any) => a + l.durationSeconds, 0)) || 'no duration'}</p>
                    </div>
                    <div className="flex flex-col gap-2 w-36">
                      <Link href={`/preview/${c.id}`} className="btn-outline"><Icon name="play" size={16} />Preview course</Link>
                      <button onClick={() => act(() => approveCourse(c.id).unwrap(), 'Course approved & published')} className="btn-primary">Approve</button>
                      <button onClick={() => { setReject(c); setReason(''); }} className="btn-danger">Reject</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
      )}

      {view === 'all' && (
        allQ.isLoading ? <PageSpinner /> : allQ.error ? <ErrorState message={getErrorMessage(allQ.error)} onRetry={() => allQ.refetch()} /> :
        (allQ.data ?? []).length === 0 ? <EmptyState icon="layers" title="No courses yet" /> : (
          <Table aria-label="All courses">
            <TableHeader><TableRow>{['Course', 'Creator', 'Status', 'Enrolled', 'Created', 'Actions'].map((h) => <TableHead key={h} scope="col">{h}</TableHead>)}</TableRow></TableHeader>
            <TableBody>
              {allQ.data!.map((c) => {
                const info = courseStatusInfo(c.status);
                return (
                  <TableRow key={c.id}>
                    <TableCell className="min-w-[240px]"><div className="flex items-center gap-3"><div className="w-20 aspect-video shrink-0 overflow-hidden bg-gray-100"><CourseThumb course={c} /></div><div className="min-w-0"><p className="font-bold line-clamp-2">{c.title}</p><p className="text-xs text-ink-muted">{money(c.priceCents)}</p></div></div></TableCell>
                    <TableCell>{c.creatorName}</TableCell>
                    <TableCell><Badge tone={info.tone}>{info.label}</Badge></TableCell>
                    <TableCell>{c.enrollments}</TableCell>
                    <TableCell className="whitespace-nowrap">{shortDate(c.createdAt)}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2">
                        <Link href={`/preview/${c.id}`} className="btn-primary px-3 py-1.5 text-xs" aria-label={`Preview ${c.title}`}><Icon name="play" size={14} />Preview</Link>
                        {c.status === 'PUBLISHED' && <Link href={`/courses/${c.slug}`} className="btn-ghost px-3 py-1.5 text-xs"><Icon name="eye" size={14} />Page</Link>}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )
      )}

      <Modal open={!!reject} onClose={() => setReject(null)} title="Reject course">
        <p className="text-sm mb-3">Tell <b>{fullName(reject?.creator)}</b> what to fix in “{reject?.title}”.</p>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={4} maxLength={500} className="input" placeholder="e.g. Lessons are missing video content" autoFocus />
        <div className="flex justify-end gap-3 mt-4"><button onClick={() => setReject(null)} className="btn-outline">Cancel</button>
          <button disabled={!reason.trim()} onClick={async () => { const problem = await firstError(RejectCourseSchema, { reason: reason.trim() }); if (problem) return toast.error(problem); const c = reject; setReject(null); act(() => rejectCourse({ id: c.id, reason: reason.trim() }).unwrap(), 'Course rejected'); }} className="btn-danger">Reject course</button></div>
      </Modal>

    </div>
  );
}
