import { tokensMatch } from '../../../src/modules/test-support/test-support.controller';

describe('test-support token check', () => {
  it('accepts only the exact token', () => {
    expect(tokensMatch('secret-token', 'secret-token')).toBe(true);
    expect(tokensMatch('secret-token ', 'secret-token')).toBe(false);
    expect(tokensMatch('wrong', 'secret-token')).toBe(false);
  });
  it('rejects a missing token and NEVER matches when no token is configured (empty === empty must not authorise)', () => {
    expect(tokensMatch(undefined, 'secret-token')).toBe(false);
    expect(tokensMatch('', '')).toBe(false);
    expect(tokensMatch('anything', '')).toBe(false);
  });
});
