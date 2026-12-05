import * as bcrypt from 'bcrypt';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PasswordHandler } from '../../../src/modules/auth/commands/password.handler';
import { createFakePrisma } from '../../helpers/fake-prisma';

const STRONG = 'NewPassw0rd!';

async function setup(user: Record<string, any> = {}) {
  const prisma = createFakePrisma();
  const refresh: any = { issue: jest.fn(async (u: any) => ({ accessToken: `access-for-${u.id}`, refreshToken: 'rid.secret' })) };
  await prisma.user.create({ data: { id: 'u1', email: 'g@example.test', role: 'USER', status: 'ACTIVE', password: null, authProvider: 'GOOGLE', googleId: 'g-1', googleEmail: 'g@example.test', ...user } });
  await prisma.refreshToken.create({ data: { id: 't-old', userId: 'u1', revoked: false } });
  return { prisma, refresh, handler: new PasswordHandler(prisma, refresh) };
}

describe('PasswordHandler.setPassword — OAuth-only accounts', () => {
  it('stores a bcrypt HASH (never the plaintext), keeps Google linked, becomes BOTH and returns a fresh session', async () => {
    const { handler, prisma } = await setup();
    const res: any = await handler.setPassword('u1', STRONG, STRONG);
    const row = prisma.db.user[0];
    expect(row.password).not.toBe(STRONG);
    expect(await bcrypt.compare(STRONG, row.password)).toBe(true);
    expect(row).toMatchObject({ googleId: 'g-1', googleEmail: 'g@example.test', authProvider: 'BOTH' });
    expect(res).toMatchObject({ accessToken: 'access-for-u1', refreshToken: 'rid.secret', user: { hasPassword: true, googleLinked: true } });
  });

  it('never leaks the hash or googleId in the response', async () => {
    const { handler } = await setup();
    const res = await handler.setPassword('u1', STRONG, STRONG);
    expect(JSON.stringify(res)).not.toMatch(/\$2[aby]\$/);
    expect(res.user).not.toHaveProperty('password');
    expect(res.user).not.toHaveProperty('googleId');
  });

  it('revokes every older session', async () => {
    const { handler, prisma } = await setup();
    await handler.setPassword('u1', STRONG, STRONG);
    expect(prisma.db.refreshToken[0].revoked).toBe(true);
  });

  it('rejects a mismatched confirmation and writes nothing', async () => {
    const { handler, prisma } = await setup();
    await expect(handler.setPassword('u1', STRONG, 'Different1!')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.db.user[0].password).toBeNull();
  });

  it('CANNOT overwrite an existing password (409), and the stored hash is unchanged', async () => {
    const hash = await bcrypt.hash('Original1!', 4);
    const { handler, prisma } = await setup({ password: hash, authProvider: 'BOTH' });
    await expect(handler.setPassword('u1', STRONG, STRONG)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.db.user[0].password).toBe(hash);
  });

  it('a duplicate / concurrent set request: exactly one wins, the other gets 409', async () => {
    const { handler, prisma } = await setup();
    const out = await Promise.allSettled([handler.setPassword('u1', 'FirstPassw0rd', 'FirstPassw0rd'), handler.setPassword('u1', 'SecondPassw0rd', 'SecondPassw0rd')]);
    expect(out.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    expect((out.find((o) => o.status === 'rejected') as PromiseRejectedResult).reason).toBeInstanceOf(ConflictException);
    expect(prisma.db.user[0].password).toBeTruthy();
  });

  it.each(['SUSPENDED', 'BANNED'])('a %s account is refused', async (status) => {
    const { handler } = await setup({ status });
    await expect(handler.setPassword('u1', STRONG, STRONG)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('an unknown / deleted account is a 404', async () => {
    const { handler } = await setup();
    await expect(handler.setPassword('ghost', STRONG, STRONG)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('the new password really works for local login afterwards (hash verifies)', async () => {
    const { handler, prisma } = await setup();
    await handler.setPassword('u1', STRONG, STRONG);
    expect(await bcrypt.compare(STRONG, prisma.db.user[0].password)).toBe(true);
    expect(await bcrypt.compare('wrong', prisma.db.user[0].password)).toBe(false);
  });
});

describe('PasswordHandler.changePassword — accounts that already have a password', () => {
  const withPassword = async () => setup({ password: await bcrypt.hash('Original1!', 4), authProvider: 'BOTH' });

  it('requires and verifies the current password', async () => {
    const { handler, prisma } = await withPassword();
    const before = prisma.db.user[0].password;
    await expect(handler.changePassword('u1', undefined, STRONG)).rejects.toThrow('Enter your current password');
    await expect(handler.changePassword('u1', 'Wrong1234', STRONG)).rejects.toThrow('Current password is incorrect');
    expect(prisma.db.user[0].password).toBe(before);
  });

  it('changes the password with the right current one, keeps Google linked and rotates sessions', async () => {
    const { handler, prisma } = await withPassword();
    await handler.changePassword('u1', 'Original1!', STRONG);
    expect(await bcrypt.compare(STRONG, prisma.db.user[0].password)).toBe(true);
    expect(prisma.db.user[0].googleId).toBe('g-1');
    expect(prisma.db.refreshToken[0].revoked).toBe(true);
  });

  it('rejects reusing the current password', async () => {
    const { handler } = await withPassword();
    await expect(handler.changePassword('u1', 'Original1!', 'Original1!')).rejects.toThrow(/different/);
  });

  it('an OAuth-only account cannot use the change flow (409 → must use Set password)', async () => {
    const { handler, prisma } = await setup();
    await expect(handler.changePassword('u1', undefined, STRONG)).rejects.toBeInstanceOf(ConflictException);
    await expect(handler.changePassword('u1', 'anything', STRONG)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.db.user[0].password).toBeNull();
  });
});
