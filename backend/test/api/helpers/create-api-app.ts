import 'reflect-metadata';
import { INestApplication, Type, ValidationPipe } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { HttpExceptionFilter } from '../../../src/common/filters/http-exception.filter';
import { env } from '../../../src/config/env';

/** A provider override: `[Token, stub]` — the stub replaces the real (infrastructure-backed) provider. */
export type Stub = [Type<unknown>, Record<string, unknown>];

/**
 * Boots a REAL Nest HTTP application around ONE controller, with the real guards, the real DTO validation and the
 * real exception filter — exactly the pipeline `main.ts` configures — but with every infrastructure-backed
 * provider (Prisma, Redis, storage, command/query handlers) replaced by a stub. No database, Redis or Kafka needed.
 */
export async function createApiApp(controller: Type<unknown>, stubs: Stub[]): Promise<{ app: INestApplication; tokenFor: (role?: string, id?: string) => string }> {
  const moduleRef = await Test.createTestingModule({
    imports: [JwtModule.register({ secret: env.jwtAccessSecret, signOptions: { expiresIn: '15m' } })],
    controllers: [controller],
    providers: stubs.map(([provide, useValue]) => ({ provide, useValue })),
  }).compile();

  const app = moduleRef.createNestApplication();
  // Same global pipeline as src/main.ts
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new HttpExceptionFilter());
  await app.init();

  const jwt = moduleRef.get(JwtService);
  const tokenFor = (role = 'STUDENT', id = 'user-1') => jwt.sign({ sub: id, email: `${id}@example.test`, role }, { secret: env.jwtAccessSecret });
  return { app, tokenFor };
}
