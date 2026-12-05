import type { CourseStatus } from '../types/course.types';

/**
 * The backend has ONE status field (CourseStatus). The product language has more states than that; instead of inventing a
 * second, conflicting status model, the extra words are DERIVED here from the real status:
 *
 *   backend status   → Status label        Approval          Publication
 *   DRAFT            → Draft               Not submitted     Not published
 *   PENDING_REVIEW   → Pending approval    Pending           Not published
 *   PUBLISHED        → Published           Approved          Published
 *   REJECTED         → Rejected            Rejected          Not published
 *   ARCHIVED         → Unpublished         Approved          Unpublished   (an approved course the creator/admin took offline)
 */
export type BadgeTone = 'gray' | 'teal' | 'amber' | 'red' | 'green' | 'dark';

export interface CourseStatusInfo {
  status: CourseStatus;
  label: string;
  approval: 'Not submitted' | 'Pending' | 'Approved' | 'Rejected';
  publication: 'Not published' | 'Published' | 'Unpublished';
  tone: BadgeTone;
}

const TABLE: Record<CourseStatus, Omit<CourseStatusInfo, 'status'>> = {
  DRAFT: { label: 'Draft', approval: 'Not submitted', publication: 'Not published', tone: 'gray' },
  PENDING_REVIEW: { label: 'Pending approval', approval: 'Pending', publication: 'Not published', tone: 'amber' },
  PUBLISHED: { label: 'Published', approval: 'Approved', publication: 'Published', tone: 'green' },
  REJECTED: { label: 'Rejected', approval: 'Rejected', publication: 'Not published', tone: 'red' },
  ARCHIVED: { label: 'Unpublished', approval: 'Approved', publication: 'Unpublished', tone: 'dark' },
};

export function courseStatusInfo(status: CourseStatus | string | undefined | null): CourseStatusInfo {
  const key = (status && status in TABLE ? status : 'DRAFT') as CourseStatus;
  return { status: key, ...TABLE[key] };
}

/** What the creator may do from the table, by status. Matches the backend rules (submit: DRAFT/REJECTED; archive: PUBLISHED). */
export const canSubmit = (s: CourseStatus) => s === 'DRAFT' || s === 'REJECTED';
export const canUnpublish = (s: CourseStatus) => s === 'PUBLISHED';
export const canEdit = (_s: CourseStatus) => true; // editing is always allowed; published edits are governed server-side
