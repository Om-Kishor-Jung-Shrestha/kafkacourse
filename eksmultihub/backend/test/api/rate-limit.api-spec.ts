import { INestApplication, UnauthorizedException } from '@nestjs/common';
import request from 'supertest';
import { AuthController } from '../../src/modules/auth/auth.controller';
import { RegisterUserHandler } from '../../src/modules/auth/commands/register-user.handler';
import { LoginUserHandler } from '../../src/modules/auth/commands/login-user.handler';
import { OtpHandler } from '../../src/modules/auth/commands/otp.handler';
import { PromoteToCreatorHandler } from '../../src/modules/auth/commands/promote-to-creator.handler';
import { RefreshTokenHandler } from '../../src/modules/auth/commands/refresh-token.handler';
import { GoogleAuthHandler } from '../../src/modules/auth/commands/google-auth.handler';
import { GoogleLinkHandler } from '../../src/modules/auth/commands/google-link.handler';
import { PasswordHandler } from '../../src/modules/auth/commands/password.handler';
import { PrismaService } from '../../src/common/prisma/prisma.service';
import { StorageService } from '../../src/common/storage/storage.service';
import { FileUrlService } from '../../src/common/storage/file-url.service';
import { defaultRateLimitStore } from '../../src/common/rate-limit/rate-limit.store';
import { createApiApp } from './helpers/create-api-app';

/** The REAL AuthController + guards + pipes, with the limiter switched ON (every other suite runs with it off). */
describe('Rate limiting on the auth API', () => {
  let app: INestApplication;
  let tokenFor: (role?: string, id?: string) => string;
  const login = { execute: jest.fn().mockRejectedValue(new UnauthorizedException('Invalid email or password')) };
  const password = { setPassword: jest.fn(), changePassword: jest.fn() };

  beforeAll(async () => {
    process.env.RATE_LIMIT_ENABLED = 'true';
    ({ app, tokenFor } = await createApiApp(AuthController, [
      [RegisterUserHandler, { execute: jest.fn() }], [LoginUserHandler, login], [OtpHandler, { generateAndSend: jest.fn(), verify: jest.fn() }],
      [PromoteToCreatorHandler, { execute: jest.fn() }], [GoogleAuthHandler, { execute: jest.fn() }],
      [GoogleLinkHandler, { social: jest.fn(), createLinkToken: jest.fn(), unlink: jest.fn() }], [RefreshTokenHandler, { refresh: jest.fn(), revoke: jest.fn(), issue: jest.fn() }],
      [PasswordHandler, password], [PrismaService, {}], [StorageService, {}], [FileUrlService, {}],
    ]));
  });
  afterAll(async () => { process.env.RATE_LIMIT_ENABLED = 'false'; await app.close(); });
  beforeEach(() => defaultRateLimitStore.reset());

  it('login: the 21st attempt inside the window is 429 with Retry-After; earlier ones reach the handler', async () => {
    for (let i = 0; i < 20; i++) await request(app.getHttpServer()).post('/api/auth/login').send({ email: 'a@b.co', password: 'WrongPass1' }).expect(401);
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email: 'a@b.co', password: 'WrongPass1' }).expect(429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    expect(res.body).toMatchObject({ statusCode: 429 });
    expect(login.execute).toHaveBeenCalledTimes(20); // the throttled request never reached the handler
  });

  it('OTP send: 6th request is 429 (limit 5)', async () => {
    for (let i = 0; i < 5; i++) await request(app.getHttpServer()).post('/api/auth/otp/send').send({ email: 'a@b.co', purpose: 'LOGIN' }).expect(201);
    await request(app.getHttpServer()).post('/api/auth/otp/send').send({ email: 'a@b.co', purpose: 'LOGIN' }).expect(429);
  });

  it('password change/set: limited PER USER, and one user hitting the limit does not block another', async () => {
    password.changePassword.mockResolvedValue({});
    const as = (id: string) => ({ Authorization: `Bearer ${tokenFor('STUDENT', id)}` });
    const body = { currentPassword: 'Old1password', newPassword: 'NewPassw0rd' };
    for (let i = 0; i < 5; i++) await request(app.getHttpServer()).patch('/api/auth/password').set(as('u1')).send(body).expect(200);
    await request(app.getHttpServer()).patch('/api/auth/password').set(as('u1')).send(body).expect(429);
    await request(app.getHttpServer()).patch('/api/auth/password').set(as('u2')).send(body).expect(200);
  });

  it('unauthenticated requests are rejected (401) BEFORE they are counted — an attacker cannot burn a victim\'s quota', async () => {
    for (let i = 0; i < 10; i++) await request(app.getHttpServer()).patch('/api/auth/password').send({ currentPassword: 'x', newPassword: 'NewPassw0rd' }).expect(401);
    password.changePassword.mockResolvedValue({});
    await request(app.getHttpServer()).patch('/api/auth/password').set({ Authorization: `Bearer ${tokenFor('STUDENT', 'victim')}` }).send({ currentPassword: 'Old1password', newPassword: 'NewPassw0rd' }).expect(200);
  });
});
