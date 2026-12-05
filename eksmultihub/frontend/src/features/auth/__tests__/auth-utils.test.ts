import { evaluatePassword, isStrongPassword } from '../utils/password-rules';
import { safeNext } from '../utils/safe-next';

describe('password rules', () => {
  it('reports each rule individually', () => {
    expect(evaluatePassword('abc')).toEqual([['At least 8 characters', false], ['One uppercase letter', false], ['One lowercase letter', true], ['One number', false]]);
  });
  it.each([['Passw0rdOK', true], ['short1A', false], ['alllowercase1', false], ['NoDigitsHere', false]])('isStrongPassword(%s) → %s', (pw, ok) => expect(isStrongPassword(pw)).toBe(ok));
});

describe('safeNext (post-login redirect target)', () => {
  it.each([['/courses/x', '/courses/x'], ['/dashboard?tab=1', '/dashboard?tab=1']])('allows same-site paths: %s', (v, out) => expect(safeNext(v)).toBe(out));
  it.each([['//evil.com'], ['https://evil.com'], [''], [null], [undefined]])('rejects %p (open-redirect protection)', (v) => expect(safeNext(v as string)).toBeNull());
});
