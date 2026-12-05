import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { LoginSchema } from '../schemas/login.schema';
import { RegisterSchema } from '../schemas/register.schema';

const messages = async <T extends object>(cls: new () => T, input: object) =>
  (await validate(plainToInstance(cls, input))).flatMap((e) => Object.values(e.constraints ?? {}));

describe('LoginSchema', () => {
  it('accepts valid credentials', async () => expect(await messages(LoginSchema, { email: 'a@b.co', password: 'x' })).toEqual([]));
  it('requires a valid email and a password', async () => {
    const m = await messages(LoginSchema, { email: 'nope', password: '' });
    expect(m).toEqual(expect.arrayContaining(['Enter a valid email address', 'Enter your password']));
  });
});

describe('RegisterSchema', () => {
  const ok = { firstName: 'Ada', lastName: 'L', email: 'ada@x.co', password: 'Passw0rdOK', confirm: 'Passw0rdOK' };
  it('accepts a complete valid form (last name optional)', async () => {
    expect(await messages(RegisterSchema, ok)).toEqual([]);
    expect(await messages(RegisterSchema, { ...ok, lastName: undefined })).toEqual([]);
  });
  it('mirrors the backend password policy', async () => {
    expect(await messages(RegisterSchema, { ...ok, password: 'short1A', confirm: 'short1A' })).toContain('Use at least 8 characters');
    expect(await messages(RegisterSchema, { ...ok, password: 'alllowercase1', confirm: 'alllowercase1' })).toContain('Add an uppercase letter');
    expect(await messages(RegisterSchema, { ...ok, password: 'NoDigitsHere', confirm: 'NoDigitsHere' })).toContain('Add a number');
  });
  it('requires the confirmation to match', async () => {
    expect(await messages(RegisterSchema, { ...ok, confirm: 'different' })).toContain('Passwords do not match.');
  });
  it('requires a first name', async () => expect(await messages(RegisterSchema, { ...ok, firstName: '' })).toContain('First name is required'));
});
