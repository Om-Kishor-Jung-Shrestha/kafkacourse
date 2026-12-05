import { ApiError, NETWORK_ERROR_MESSAGE, getErrorMessage, getErrorStatus, messageFromBody } from '../api-error';

describe('messageFromBody', () => {
  it('joins validation arrays, uses strings as-is, otherwise falls back', () => {
    expect(messageFromBody({ message: ['a must be an email', 'b too short'] }, 'x')).toBe('a must be an email. b too short');
    expect(messageFromBody({ message: 'Course not found' }, 'x')).toBe('Course not found');
    expect(messageFromBody({}, 'fallback')).toBe('fallback');
    expect(messageFromBody(null, 'fallback')).toBe('fallback');
  });
});

describe('getErrorMessage (RTK Query errors → user-facing text)', () => {
  it('network failure → the "Cannot reach the server" message (what users saw when Kong was down)', () => {
    expect(getErrorMessage({ status: 'FETCH_ERROR', error: 'TypeError: Failed to fetch' })).toBe(NETWORK_ERROR_MESSAGE);
  });
  it('HTTP error with a Nest body → its message', () => {
    expect(getErrorMessage({ status: 400, data: { message: ['email must be an email'] } })).toBe('email must be an email');
  });
  it('HTTP error without a usable body → "Request failed (status)"', () => {
    expect(getErrorMessage({ status: 500, data: 'boom' })).toBe('Request failed (500)');
  });
  it('plain Errors and ApiErrors → their message', () => {
    expect(getErrorMessage(new Error('boom'))).toBe('boom');
    expect(getErrorMessage(new ApiError('Upload failed (413)', 413))).toBe('Upload failed (413)');
  });
  it('unknown → fallback', () => {
    expect(getErrorMessage(undefined, 'Something went wrong')).toBe('Something went wrong');
  });
});

describe('getErrorStatus', () => {
  it('returns numeric HTTP statuses only', () => {
    expect(getErrorStatus({ status: 403 })).toBe(403);
    expect(getErrorStatus({ status: 'FETCH_ERROR' })).toBeUndefined();
    expect(getErrorStatus(null)).toBeUndefined();
  });
});
