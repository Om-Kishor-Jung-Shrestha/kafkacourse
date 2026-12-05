/**
 * Who may PREVIEW (open the course player on) a course without being enrolled in it.
 *
 *   - the course's owner (creator)       → their own course only, in ANY status (draft, pending, rejected, published, archived)
 *   - ADMIN and SUPERADMIN               → every course, in ANY status
 *   - everyone else (students, other creators) → never: they follow the normal enrollment / purchase rules
 *
 * This is the single source of truth for preview authorisation; the preview endpoint and its tests use it.
 * It deliberately knows nothing about enrollment, so preview access can never be confused with owning a course.
 */
export type PreviewUser = { id: string; role?: string | null };

export const isStaffRole = (role?: string | null): boolean => role === 'ADMIN' || role === 'SUPERADMIN';

export function canPreviewCourse(user: PreviewUser | null | undefined, course: { creatorId: string }): boolean {
  if (!user) return false;
  if (isStaffRole(user.role)) return true;
  return course.creatorId === user.id; // ownership is what matters, not the current role label
}
