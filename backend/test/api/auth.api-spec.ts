import { ConflictException, INestApplication, UnauthorizedException } from '@nestjs/common';
import request from 'supertest';
import { AuthController } from '../../src/modules/auth/auth.controller';
import { RegisterUserHandler } from '../../src/modules/auth/commands/register-user.handler';
import { LoginUserHandler } from '../../src/modules/auth/commands/login-user.handler';
import { OtpHandler } from '../../src/modules/auth/commands/otp.handler';
import { PromoteToCreatorHandler } from '../../src/modules/auth/commands/promote-to-creator.handler';
import { RefreshTokenHandler } from '../../src/modules/auth/commands/refresh-token.handler';
import { GoogleAuthHandler } from '../../src/modules/auth/commands/google-auth.handler';
import { PasswordHandler } from '../../src/modules/auth/commands/password.handler';
import { GoogleLinkHandler } from '../../src/modules/auth/commands/google-link.handler';
import { PrismaService } from '../../src/common/prisma/prisma.service';
import { StorageService } from '../../src/common/storage/storage.service';
import { FileUrlService } from '../../src/common/storage/file-url.service';
import { env } from '../../src/config/env';
import { createApiApp } from './helpers/create-api-app';

describe('Auth API (/api/auth)', () => {
  let app: INestApplication;
  let tokenFor: (role?: string, id?: string) => string;
  const registerHandler = { execute: jest.fn() };
  const loginHandler = { execute: jest.fn() };
  const refreshHandler = { refresh: jest.fn(), revoke: jest.fn(), issue: jest.fn() };
  const otpHandler = { generateAndSend: jest.fn(), verify: jest.fn() };
  const passwordHandler = { setPassword: jest.fn(), changePassword: jest.fn() };
  const prisma = { user: { findUniqueOrThrow: jest.fn() } };

  beforeAll(async () => {
    ({ app, tokenFor } = await createApiApp(AuthController, [
      [RegisterUserHandler, registerHandler],
      [LoginUserHandler, loginHandler],
      [OtpHandler, otpHandler],
      [PromoteToCreatorHandler, { execute: jest.fn() }],
      [GoogleAuthHandler, { execute: jest.fn() }],
      [GoogleLinkHandler, { social: jest.fn(), createLinkToken: jest.fn(), unlink: jest.fn() }],
      [RefreshTokenHandler, refreshHandler],
      [PasswordHandler, passwordHandler],
      [PrismaService, prisma],
      [StorageService, {}],
      [FileUrlService, {}],
    ]));
  });
  afterAll(async () => app.close());
  beforeEach(() => jest.clearAllMocks());

  describe('POST /register', () => {
    const valid = { email: 'New.User@Example.com ', password: 'Passw0rdOK', firstName: 'New', lastName: 'User' };

    it('creates the account and passes a normalised (trimmed, lower-cased) email to the handler', async () => {
      registerHandler.execute.mockResolvedValue({ user: { id: 'u1' }, accessToken: 'a', refreshToken: 'r' });
      const res = await request(app.getHttpServer()).post('/api/auth/register').send(valid).expect(201);
      expect(registerHandler.execute).toHaveBeenCalledWith('new.user@example.com', 'Passw0rdOK', 'New', 'User');
      expect(res.body.user.id).toBe('u1');
    });

    it.each([
      ['an invalid email', { ...valid, email: 'not-an-email' }],
      ['a password shorter than 8 characters', { ...valid, password: 'Ab1' }],
      ['a password without an uppercase letter, lowercase letter and digit', { ...valid, password: 'alllowercase' }],
      ['a missing first name', { email: 'a@b.co', password: 'Passw0rdOK' }],
    ])('rejects %s with 400 and never reaches the handler', async (_label, body) => {
      const res = await request(app.getHttpServer()).post('/api/auth/register').send(body).expect(400);
      expect(res.body.message).toBeDefined();
      expect(registerHandler.execute).not.toHaveBeenCalled();
    });

    it('rejects unknown properties (forbidNonWhitelisted) — blocks mass-assignment such as role', async () => {
      await request(app.getHttpServer()).post('/api/auth/register').send({ ...valid, role: 'SUPERADMIN' }).expect(400);
      expect(registerHandler.execute).not.toHaveBeenCalled();
    });
  });

  describe('POST /login', () => {
    it('returns the handler result and forwards the client IP', async () => {
      loginHandler.execute.mockResolvedValue({ accessToken: 'a', refreshToken: 'r', user: { id: 'u1' } });
      const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email: 'a@b.co', password: 'Passw0rdOK' }).expect(201);
      expect(res.body.accessToken).toBe('a');
      expect(loginHandler.execute).toHaveBeenCalledWith('a@b.co', 'Passw0rdOK', expect.any(String));
    });

    it('propagates a 401 from the handler as a JSON error body', async () => {
      loginHandler.execute.mockRejectedValue(new UnauthorizedException('Invalid email or password'));
      const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email: 'a@b.co', password: 'WrongPass1' }).expect(401);
      expect(res.body.message).toBe('Invalid email or password');
    });

    it('rejects a malformed body with 400', async () => {
      await request(app.getHttpServer()).post('/api/auth/login').send({ email: 'a@b.co' }).expect(400);
    });
  });

  describe('POST /refresh and /logout', () => {
    it('rotates a refresh token', async () => {
      refreshHandler.refresh.mockResolvedValue({ accessToken: 'new-a', refreshToken: 'new-r' });
      const res = await request(app.getHttpServer()).post('/api/auth/refresh').send({ refreshToken: 'x'.repeat(40) }).expect(201);
      expect(res.body.accessToken).toBe('new-a');
      expect(refreshHandler.refresh).toHaveBeenCalledWith('x'.repeat(40));
    });

    it('rejects a refresh token that is too short (400)', async () => {
      await request(app.getHttpServer()).post('/api/auth/refresh').send({ refreshToken: 'short' }).expect(400);
      expect(refreshHandler.refresh).not.toHaveBeenCalled();
    });
  });

  describe('OTP', () => {
    it('rejects an unknown OTP purpose', async () => {
      await request(app.getHttpServer()).post('/api/auth/otp/send').send({ email: 'a@b.co', purpose: 'HACK' }).expect(400);
    });

    it('rejects a code that is not exactly 6 characters', async () => {
      await request(app.getHttpServer()).post('/api/auth/otp/verify').send({ email: 'a@b.co', purpose: 'LOGIN', code: '123' }).expect(400);
    });
  });

  describe('GET /google/status', () => {
    it('reports whether Google sign-in is configured', async () => {
      const res = await request(app.getHttpServer()).get('/api/auth/google/status').expect(200);
      expect(res.body).toEqual({ enabled: env.googleOAuthConfigured });
    });
  });

  describe('GET /me (authentication)', () => {
    it('401 without a bearer token', async () => {
      const res = await request(app.getHttpServer()).get('/api/auth/me').expect(401);
      expect(res.body.message).toBe('Missing bearer token');
    });

    it('401 with a garbage token', async () => {
      const res = await request(app.getHttpServer()).get('/api/auth/me').set('Authorization', 'Bearer not.a.jwt').expect(401);
      expect(res.body.message).toBe('Invalid or expired token');
    });

    it('200 with a valid token, and never exposes the password hash or googleId', async () => {
      prisma.user.findUniqueOrThrow.mockResolvedValue({ id: 'user-1', email: 'user-1@example.test', password: 'HASH', googleId: null, authProvider: 'LOCAL', role: 'STUDENT' });
      const res = await request(app.getHttpServer()).get('/api/auth/me').set('Authorization', `Bearer ${tokenFor('STUDENT', 'user-1')}`).expect(200);
      expect(res.body).toMatchObject({ id: 'user-1', hasPassword: true, googleLinked: false });
      expect(res.body.password).toBeUndefined();
      expect(res.body.googleId).toBeUndefined();
    });
  });

  describe('password endpoints', () => {
    const auth = () => ({ Authorization: `Bearer ${tokenFor('STUDENT', 'user-1')}` });
    const ok = 'NewPassw0rd';
    beforeEach(() => { passwordHandler.setPassword.mockReset(); passwordHandler.changePassword.mockReset(); });

    it('POST /password/set → 401 without a session; the handler is never reached', async () => {
      await request(app.getHttpServer()).post('/api/auth/password/set').send({ newPassword: ok, confirmPassword: ok }).expect(401);
      expect(passwordHandler.setPassword).not.toHaveBeenCalled();
    });

    it('POST /password/set → passes the authenticated user id (never a client-supplied one)', async () => {
      passwordHandler.setPassword.mockResolvedValue({ user: { id: 'user-1', hasPassword: true }, accessToken: 'a', refreshToken: 'r' });
      const res = await request(app.getHttpServer()).post('/api/auth/password/set').set(auth()).send({ newPassword: ok, confirmPassword: ok }).expect(201);
      expect(passwordHandler.setPassword).toHaveBeenCalledWith('user-1', ok, ok);
      expect(res.body.user.hasPassword).toBe(true);
    });

    it.each([
      ['too short', { newPassword: 'Ab1', confirmPassword: 'Ab1' }],
      ['no uppercase / digit', { newPassword: 'alllowercase', confirmPassword: 'alllowercase' }],
      ['missing confirmation', { newPassword: ok }],
      ['an injected userId', { newPassword: ok, confirmPassword: ok, userId: 'someone-else' }],
    ])('POST /password/set → 400 for %s', async (_n, body) => {
      await request(app.getHttpServer()).post('/api/auth/password/set').set(auth()).send(body).expect(400);
      expect(passwordHandler.setPassword).not.toHaveBeenCalled();
    });

    it('POST /password/set → surfaces the handler 409 when a password already exists', async () => {
      passwordHandler.setPassword.mockRejectedValue(new ConflictException('This account already has a password — use "Change password" instead'));
      await request(app.getHttpServer()).post('/api/auth/password/set').set(auth()).send({ newPassword: ok, confirmPassword: ok }).expect(409);
    });

    it('PATCH /password → 401 without a session, 400 for a weak new password, otherwise delegates with the current password', async () => {
      await request(app.getHttpServer()).patch('/api/auth/password').send({ currentPassword: 'x', newPassword: ok }).expect(401);
      await request(app.getHttpServer()).patch('/api/auth/password').set(auth()).send({ currentPassword: 'Old1password', newPassword: 'weak' }).expect(400);
      passwordHandler.changePassword.mockResolvedValue({ user: {}, accessToken: 'a', refreshToken: 'r' });
      await request(app.getHttpServer()).patch('/api/auth/password').set(auth()).send({ currentPassword: 'Old1password', newPassword: ok }).expect(200);
      expect(passwordHandler.changePassword).toHaveBeenCalledWith('user-1', 'Old1password', ok);
    });
  });
});
