import { canPreviewCourse, isStaffRole } from '../../../src/modules/course/course-access';

const course = { creatorId: 'creator-1' };

describe('canPreviewCourse — who may open a course player without an enrollment', () => {
  it('the course owner may preview their own course', () => {
    expect(canPreviewCourse({ id: 'creator-1', role: 'CREATOR' }, course)).toBe(true);
  });

  it('another creator may NOT preview someone else’s private course', () => {
    expect(canPreviewCourse({ id: 'creator-2', role: 'CREATOR' }, course)).toBe(false);
  });

  it.each(['ADMIN', 'SUPERADMIN'])('%s may preview any course', (role) => {
    expect(canPreviewCourse({ id: 'someone-else', role }, course)).toBe(true);
  });

  it('a regular student may NOT preview (they follow the enrollment / purchase rules)', () => {
    expect(canPreviewCourse({ id: 'student-1', role: 'USER' }, course)).toBe(false);
  });

  it('an anonymous caller may not preview', () => {
    expect(canPreviewCourse(null, course)).toBe(false);
    expect(canPreviewCourse(undefined, course)).toBe(false);
  });

  it('isStaffRole recognises only ADMIN and SUPERADMIN', () => {
    expect(['ADMIN', 'SUPERADMIN', 'CREATOR', 'USER', undefined, null].map(isStaffRole)).toEqual([true, true, false, false, false, false]);
  });
});
