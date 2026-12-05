import { JwtService } from '@nestjs/jwt';
import { GoogleLinkHandler } from '../../../src/modules/auth/commands/google-link.handler';
import { createFakePrisma } from '../../helpers/fake-prisma';

const profile = (over: any = {}) => ({ googleId: 'g-1', email: 'me@gmail.com', firstName: 'Ada', lastName: 'L', avatarUrl: 'https://img/x.png', ...over });

function setup() {
  const prisma = createFakePrisma();
  const handler = new GoogleLinkHandler(prisma, new JwtService({}));
  const addUser = (over: any = {}) => prisma.user.create({ data: { id: 'u1', email: 'me@gmail.com', password: 'hash', authProvider: 'EMAIL', isEmailVerified: false, googleId: null, ...over } });
  return { prisma, handler, addUser };
}

describe('Google account linking', () => {
  it('link tokens are bound to the user and the "link-google" purpose', async () => {
    const { handler } = setup();
    const t = await handler.createLinkToken('u1');
    expect(await handler.verifyLinkToken(t)).toBe('u1');
    await expect(handler.verifyLinkToken('garbage')).rejects.toThrow(/expired/);
    const other = await new JwtService({}).signAsync({ sub: 'u1', purpose: 'login' }, { secret: process.env.JWT_ACCESS_SECRET ?? 'a' });
    await expect(handler.verifyLinkToken(other)).rejects.toThrow();
  });

  it('connects Google to the signed-in user, stores the Google profile, verifies a matching email and emits user.google.linked', async () => {
    const { prisma, handler, addUser } = setup();
    await addUser();
    const dto: any = await handler.link('u1', profile());
    expect(dto).toMatchObject({ googleLinked: true, authProvider: 'BOTH', isEmailVerified: true, googleEmail: 'me@gmail.com', googleName: 'Ada L' });
    expect(dto).not.toHaveProperty('password');
    expect(prisma.db.outboxEvent[0]).toMatchObject({ topic: 'user.google.linked', payload: { userId: 'u1', email: 'me@gmail.com', googleEmail: 'me@gmail.com' } });
  });

  it('a Google account with a DIFFERENT email can still be connected on purpose (explicit link) without verifying the account email', async () => {
    const { handler, addUser } = setup();
    await addUser({ email: 'work@corp.com' });
    const dto: any = await handler.link('u1', profile({ email: 'private@gmail.com' }));
    expect(dto).toMatchObject({ googleLinked: true, googleEmail: 'private@gmail.com', isEmailVerified: false });
  });

  it('refuses a Google account already connected to someone else', async () => {
    const { handler, addUser, prisma } = setup();
    await addUser();
    await prisma.user.create({ data: { id: 'u2', email: 'other@x.com', googleId: 'g-1' } });
    await expect(handler.link('u1', profile())).rejects.toThrow(/already connected to another/);
  });

  it('refuses to swap silently when a different Google account is already connected', async () => {
    const { handler, addUser } = setup();
    await addUser({ googleId: 'g-OLD' });
    await expect(handler.link('u1', profile())).rejects.toThrow(/Disconnect it first/);
  });

  it('re-linking the same Google account is idempotent (no duplicate event)', async () => {
    const { handler, addUser, prisma } = setup();
    await addUser();
    await handler.link('u1', profile());
    await handler.link('u1', profile());
    expect(prisma.db.outboxEvent.filter((e: any) => e.topic === 'user.google.linked')).toHaveLength(1);
  });

  it('disconnect clears the Google data, returns to EMAIL and emits user.google.unlinked', async () => {
    const { handler, addUser, prisma } = setup();
    await addUser();
    await handler.link('u1', profile());
    const dto: any = await handler.unlink('u1');
    expect(dto).toMatchObject({ googleLinked: false, authProvider: 'EMAIL', googleEmail: null });
    expect(prisma.db.outboxEvent.some((e: any) => e.topic === 'user.google.unlinked')).toBe(true);
  });

  it('refuses to disconnect Google when it is the only way to sign in (no password) — prevents lock-out', async () => {
    const { handler, addUser } = setup();
    await addUser({ password: null, authProvider: 'GOOGLE', googleId: 'g-1' });
    await expect(handler.unlink('u1')).rejects.toThrow(/Set a password first/);
  });

  it('reports social status incl. whether disconnecting is allowed', async () => {
    const { handler, addUser } = setup();
    await addUser({ googleId: 'g-1', googleEmail: 'me@gmail.com', password: null });
    expect((await handler.social('u1')).google).toMatchObject({ linked: true, email: 'me@gmail.com', canDisconnect: false });
  });
});
