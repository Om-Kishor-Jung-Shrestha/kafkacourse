import { canSubmit, canUnpublish, courseStatusInfo } from '../utils/course-status';

describe('courseStatusInfo — wording derived from the ONE backend status', () => {
  it.each([
    ['DRAFT', 'Draft', 'Not submitted', 'Not published'],
    ['PENDING_REVIEW', 'Pending approval', 'Pending', 'Not published'],
    ['PUBLISHED', 'Published', 'Approved', 'Published'],
    ['REJECTED', 'Rejected', 'Rejected', 'Not published'],
    ['ARCHIVED', 'Unpublished', 'Approved', 'Unpublished'],
  ])('%s → %s / %s / %s', (status, label, approval, publication) => {
    expect(courseStatusInfo(status)).toMatchObject({ status, label, approval, publication });
  });
  it('falls back to Draft for unknown or missing values', () => {
    expect(courseStatusInfo(undefined).status).toBe('DRAFT');
    expect(courseStatusInfo('WHATEVER').label).toBe('Draft');
  });
});

describe('allowed actions mirror the backend rules', () => {
  it('submit: DRAFT and REJECTED only', () => {
    expect((['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'ARCHIVED'] as const).filter(canSubmit)).toEqual(['DRAFT', 'REJECTED']);
  });
  it('unpublish: PUBLISHED only', () => {
    expect((['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'ARCHIVED'] as const).filter(canUnpublish)).toEqual(['PUBLISHED']);
  });
});
