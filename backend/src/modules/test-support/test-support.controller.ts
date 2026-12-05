import { Body, Controller, ForbiddenException, Headers, Post } from '@nestjs/common';
import * as crypto from 'crypto';
import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { UserMapper } from '../../common/mappers/user.mapper';
import { RefreshTokenHandler } from '../auth/commands/refresh-token.handler';
import { env } from '../../config/env';

class CreateGoogleOnlyUserDto {
  @IsEmail() email: string;
  @IsOptional() @IsString() @MaxLength(60) firstName?: string;
  @IsOptional() @IsString() @MaxLength(60) lastName?: string;
}

/** Constant-time token comparison (never leaks how many leading characters matched). */
export function tokensMatch(given: string | undefined, expected: string): boolean {
  if (!given || !expected) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * TEST SUPPORT — registered ONLY when E2E_TEST_SUPPORT=true AND NODE_ENV is not "production" (see TestSupportModule.register), and
 * every call must carry the shared E2E_TEST_SUPPORT_TOKEN. It exists because "a user who signed up with Google" cannot be created
 * through the public API without a real Google login, and the set-password flow needs a fresh such user per test.
 */
@Controller('api/test-support')
export class TestSupportController {
  constructor(private prisma: PrismaService, private refresh: RefreshTokenHandler) {}

  @Post('google-only-user')
  async createGoogleOnlyUser(@Headers('x-test-support-token') token: string | undefined, @Body() dto: CreateGoogleOnlyUserDto) {
    if (env.nodeEnv === 'production' || !env.testSupport.enabled || !tokensMatch(token, env.testSupport.token)) throw new ForbiddenException('Test support is not available');
    const email = dto.email.trim().toLowerCase();
    const googleId = `e2e-google-${crypto.randomUUID()}`;
    const user = await this.prisma.user.create({
      data: { email, password: null, firstName: dto.firstName ?? 'Google', lastName: dto.lastName ?? 'Only', role: 'USER', status: 'ACTIVE', isEmailVerified: true, authProvider: 'GOOGLE', googleId, googleEmail: email },
    });
    const session = await this.refresh.issue(user);
    return { user: UserMapper.toDto(user), ...session };
  }
}
