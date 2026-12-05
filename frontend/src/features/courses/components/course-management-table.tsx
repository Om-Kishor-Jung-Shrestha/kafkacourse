'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { getErrorMessage } from '@/infrastructure/api';
import { EmptyState, ErrorState, PageSpinner } from '@/shared/components/feedback';
import { useToast } from '@/shared/components/feedback';
import { Badge, Button, Icon, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui';
import { money, shortDate } from '@/shared/lib/format';
import { useGetMyCoursesQuery, useSubmitCourseMutation, useUnpublishCourseMutation } from '../api/course-api';
import type { CreatorCourse } from '../types/course.types';
import { canSubmit, canUnpublish, courseStatusInfo } from '../utils/course-status';
import { STATUS_FILTERS, filterCourses, lessonCount, paginate, type StatusFilter } from '../utils/course-table';
import { CourseThumb } from './course-thumb';

/**
 * "My courses": a structured, filterable, paginated table of the signed-in creator's courses — thumbnail, name, status,
 * approval, publication, created date and actions (preview, manage, view, submit, unpublish).
 * Status words are derived from the backend CourseStatus (see utils/course-status.ts); no second status model exists.
 */
export function CourseManagementTable() {
  const toast = useToast();
  const { data, isLoading, error, refetch } = useGetMyCoursesQuery();
  const [submitCourse] = useSubmitCourseMutation();
  const [unpublishCourse] = useUnpublishCourseMutation();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const [page, setPage] = useState(1);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const filtered = useMemo(() => filterCourses(data ?? [], q, status), [data, q, status]);
  const { rows, totalPages, page: current } = paginate(filtered, page);

  async function run(id: string, action: () => Promise<unknown>, success: string) {
    setPendingId(id);
    try { await action(); toast.success(success); } catch (e) { toast.error(getErrorMessage(e)); } finally { setPendingId(null); }
  }

  if (isLoading) return <PageSpinner />;
  if (error) return <ErrorState message={getErrorMessage(error)} onRetry={() => refetch()} />;
  if (!data || data.length === 0) {
    return <EmptyState icon="layers" title="Create your first course" text="Add sections and lessons, then submit it for review." action={<Link href="/creator/courses/new" className="btn-primary">Create a course</Link>} />;
  }

  return (
    <div data-testid="course-management-table">
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <label className="relative flex-1 min-w-[200px] max-w-sm">
          <span className="sr-only">Search my courses</span>
          <Icon name="search" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search my courses" className="input pl-9 py-2" />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <span className="font-bold">Status</span>
          <select value={status} onChange={(e) => { setStatus(e.target.value as StatusFilter); setPage(1); }} className="input w-auto py-2">
            {STATUS_FILTERS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
        <span className="text-sm text-ink-muted ml-auto">{filtered.length} course{filtered.length === 1 ? '' : 's'}</span>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-ink-muted py-8 text-center border border-dashed border-border">No courses match your filters.</p>
      ) : (
        <Table aria-label="My courses">
          <TableHeader>
            <TableRow>
              {['Course', 'Status', 'Approval', 'Publication', 'Created', 'Actions'].map((h) => <TableHead key={h} scope="col">{h}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((c) => <CourseRowItem key={c.id} course={c} busy={pendingId === c.id} onSubmit={() => run(c.id, () => submitCourse(c.id).unwrap(), 'Submitted for review')} onUnpublish={() => run(c.id, () => unpublishCourse(c.id).unwrap(), 'Course unpublished')} />)}
          </TableBody>
        </Table>
      )}

      {totalPages > 1 && (
        <nav className="flex items-center justify-center gap-3 mt-4 text-sm" aria-label="Course table pagination">
          <Button size="sm" disabled={current <= 1} onClick={() => setPage(current - 1)} aria-label="Previous page"><Icon name="left" size={14} /></Button>
          <span>Page {current} of {totalPages}</span>
          <Button size="sm" disabled={current >= totalPages} onClick={() => setPage(current + 1)} aria-label="Next page"><Icon name="right" size={14} /></Button>
        </nav>
      )}
    </div>
  );
}

function CourseRowItem({ course: c, busy, onSubmit, onUnpublish }: { course: CreatorCourse; busy: boolean; onSubmit: () => void; onUnpublish: () => void }) {
  const info = courseStatusInfo(c.status);
  const enrolled = (c as any)._count?.enrollments ?? c.enrollmentCount ?? 0;
  return (
    <TableRow>
      <TableCell className="min-w-[260px]">
        <div className="flex items-center gap-3">
          <div className="w-24 aspect-video shrink-0 overflow-hidden bg-gray-100"><CourseThumb course={c} /></div>
          <div className="min-w-0">
            <Link href={`/creator/courses/${c.id}/manage`} className="font-bold hover:text-primary line-clamp-2">{c.title}</Link>
            <p className="text-xs text-ink-muted mt-0.5">{money(c.priceCents)} • {enrolled} enrolled • {lessonCount(c)} lessons</p>
          </div>
        </div>
      </TableCell>
      <TableCell>
        <Badge tone={info.tone}>{info.label}</Badge>
        {c.status === 'REJECTED' && c.rejectionReason && <p className="text-xs text-error mt-1.5 max-w-[220px]">Rejected: {c.rejectionReason}</p>}
      </TableCell>
      <TableCell>{info.approval}</TableCell>
      <TableCell>{info.publication}</TableCell>
      <TableCell className="whitespace-nowrap">{shortDate(c.createdAt)}</TableCell>
      <TableCell>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/preview/${c.id}`} className="btn-primary px-3 py-1.5 text-xs" aria-label={`Preview ${c.title}`}><Icon name="play" size={14} />Preview</Link>
          <Link href={`/creator/courses/${c.id}/manage`} className="btn-dark px-3 py-1.5 text-xs" aria-label={`Manage ${c.title}`}><Icon name="edit" size={14} />Manage</Link>
          {c.status === 'PUBLISHED' && <Link href={`/courses/${c.slug}`} className="btn-ghost px-3 py-1.5 text-xs" aria-label={`View ${c.title} on the site`}><Icon name="eye" size={14} />View</Link>}
          {canSubmit(c.status) && <Button size="sm" disabled={busy} onClick={onSubmit}>{c.status === 'REJECTED' ? 'Resubmit' : 'Submit for review'}</Button>}
          {canUnpublish(c.status) && <Button size="sm" disabled={busy} onClick={onUnpublish}>Unpublish</Button>}
        </div>
      </TableCell>
    </TableRow>
  );
}
