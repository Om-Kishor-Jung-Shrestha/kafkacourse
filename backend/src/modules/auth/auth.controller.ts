import { BadRequestException, Body, Controller, Delete, Get, Patch, Post, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { RegisterDto, LoginDto, OtpSendDto, OtpVerifyDto, RefreshDto, UpdateProfileDto, ChangePasswordDto, SetPasswordDto } from './dto/auth.request.dto';
import { RegisterUserHandler } from './commands/register-user.handler';
import { LoginUserHandler } from './commands/login-user.handler';
import { OtpHandler } from './commands/otp.handler';
import { PromoteToCreatorHandler } from './commands/promote-to-creator.handler';
import { RefreshTokenHandler } from './commands/refresh-token.handler';
import { RateLimitGuard } from '../../common/rate-limit/rate-limit.guard';
import { LIMITS, RateLimit } from '../../common/rate-limit/rate-limit.decorator';
import { PasswordHandler } from './commands/password.handler';
import { GoogleAuthHandler } from './commands/google-auth.handler';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { GoogleOAuthGuard } from '../../common/guards/google-oauth.guard';
import { GoogleLinkHandler } from './commands/google-link.handler';
import { GoogleConfiguredGuard } from '../../common/guards/google-configured.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { UserMapper } from '../../common/mappers/user.mapper';
import { FileUrlService } from '../../common/storage/file-url.service';
import { StorageService } from '../../common/storage/storage.service';
import { env } from '../../config/env';

@Controller('api/auth')
export class AuthController {
  constructor(
    private registerHandler: RegisterUserHandler,
    private loginHandler: LoginUserHandler,
    private otpHandler: OtpHandler,
    private promoteHandler: PromoteToCreatorHandler,
    private googleAuthHandler: GoogleAuthHandler,
    private googleLink: GoogleLinkHandler,
    private refreshHandler: RefreshTokenHandler,
    private passwords: PasswordHandler,
    private prisma: PrismaService,
    private storage: StorageService,
    private fileUrls: FileUrlService,
  ) {}

  @UseGuards(RateLimitGuard)
  @RateLimit(LIMITS.register)
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.registerHandler.execute(dto.email, dto.password, dto.firstName, dto.lastName);
  }

  @UseGuards(RateLimitGuard)
  @RateLimit(LIMITS.login)
  @Post('login')
  login(@Body() dto: LoginDto, @Req() req: any) {
    return this.loginHandler.execute(dto.email, dto.password, req.ip ?? '0.0.0.0');
  }

  // Rotating refresh: exchange a refresh token for a new access + refresh pair.
  @UseGuards(RateLimitGuard)
  @RateLimit(LIMITS.refresh)
  @Post('refresh')
  refresh(@Body() dto: RefreshDto) {
    return this.refreshHandler.refresh(dto.refreshToken);
  }

  @Post('logout')
  logout(@Body() dto: RefreshDto) {
    return this.refreshHandler.revoke(dto.refreshToken);
  }

  @UseGuards(RateLimitGuard)
  @RateLimit(LIMITS.otpSend)
  @Post('otp/send')
  sendOtp(@Body() dto: OtpSendDto) {
    return this.otpHandler.generateAndSend(dto.email, dto.purpose);
  }

  @UseGuards(RateLimitGuard)
  @RateLimit(LIMITS.otpVerify)
  @Post('otp/verify')
  verifyOtp(@Body() dto: OtpVerifyDto) {
    return this.otpHandler.verify(dto.email, dto.purpose, dto.code);
  }

  // §17 — lets the frontend show/hide the "Continue with Google" button
  // without ever hitting a dead route (GoogleConfiguredGuard would 503 the
  // actual /google route if this isn't set up).
  @Get('google/status')
  googleStatus() {
    return { enabled: env.googleOAuthConfigured };
  }

  // Step 1 of §17: frontend navigates the browser here directly (not fetch),
  // which redirects to Google's consent screen.
  @UseGuards(GoogleConfiguredGuard, GoogleOAuthGuard)
  @Get('google')
  googleAuthStart() {
    // AuthGuard('google') intercepts the request and redirects to Google;
    // this method body never actually runs.
  }

  // Step 2 of §17: Google redirects back here with an auth code; Passport's
  // GoogleStrategy exchanges it for a profile (see google.strategy.ts),
  // then we redirect to the frontend with tokens in the query string.
  @UseGuards(GoogleConfiguredGuard, GoogleOAuthGuard)
  @Get('google/callback')
  async googleAuthCallback(@Req() req: any, @Res() res: Response) {
    // `state` present ⇒ an explicit "Connect Google" started from Account Settings; otherwise a normal sign-in.
    const linkToken = typeof req.query?.state === 'string' ? req.query.state : undefined;
    if (linkToken) {
      try {
        const userId = await this.googleLink.verifyLinkToken(linkToken);
        await this.googleLink.link(userId, req.user);
        return res.redirect(`${env.frontendUrl}/profile?google=linked#google`);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Could not connect your Google account';
        return res.redirect(`${env.frontendUrl}/profile?google=error&message=${encodeURIComponent(message)}#google`);
      }
    }
    try {
      const { accessToken, refreshToken, user } = await this.googleAuthHandler.execute(req.user, req.ip ?? '0.0.0.0');
      const params = new URLSearchParams({
        accessToken,
        refreshToken,
        user: JSON.stringify(user),
      });
      res.redirect(`${env.frontendUrl}/auth/callback?${params.toString()}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google sign-in failed';
      res.redirect(`${env.frontendUrl}/login?error=${encodeURIComponent(message)}`);
    }
  }

  // ── Account Settings → Social ──
  @UseGuards(JwtAuthGuard)
  @Get('social')
  socialStatus(@CurrentUser() user: any) {
    return this.googleLink.social(user.id);
  }

  // Step 0 of "Connect Google": a short-lived token proving WHO is connecting (the browser then navigates to /google?linkToken=…).
  @UseGuards(JwtAuthGuard, GoogleConfiguredGuard)
  @Post('google/link-token')
  async googleLinkToken(@CurrentUser() user: any) {
    return { linkToken: await this.googleLink.createLinkToken(user.id) };
  }

  @UseGuards(JwtAuthGuard)
  @Delete('google')
  disconnectGoogle(@CurrentUser() user: any) {
    return this.googleLink.unlink(user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('promote-to-creator')
  promote(@CurrentUser() user: any) {
    return this.promoteHandler.execute(user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('avatar')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } })) // 5MB, matches §14.5 PROFILE limit
  async uploadAvatar(@CurrentUser() user: any, @UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('No file uploaded');
    if (!/^image\/(jpeg|png|webp)$/.test(file.mimetype)) {
      throw new BadRequestException('Only JPEG, PNG, or WEBP images are allowed for avatars');
    }
    // Public image: stable /api/files/:id URL. The previous avatar's file is deleted via an event (file.deletion.requested).
    const asset = await this.storage.save({ file: { buffer: file.buffer, originalName: file.originalname, mimeType: file.mimetype, size: file.size }, category: 'IMAGE', purpose: 'AVATAR', ownerId: user.id, entityType: 'User', entityId: user.id, isPublic: true });
    const updated = await this.prisma.$transaction(async (tx) => {
      const before = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { avatarAssetId: true } });
      await this.storage.requestDeletion(before.avatarAssetId, tx);
      return tx.user.update({ where: { id: user.id }, data: { avatarAssetId: asset.id, avatarUrl: this.fileUrls.urlFor(asset) } });
    });
    return UserMapper.toDto(updated);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('profile')
  async updateProfile(@CurrentUser() user: any, @Body() dto: UpdateProfileDto) {
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { firstName: dto.firstName?.trim() || undefined, lastName: dto.lastName?.trim() ?? undefined },
    });
    return UserMapper.toDto(updated);
  }

  // Accounts that already have a local password: current password + new password.
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit(LIMITS.passwordWrite)
  @Patch('password')
  changePassword(@CurrentUser() user: any, @Body() dto: ChangePasswordDto) {
    return this.passwords.changePassword(user.id, dto.currentPassword, dto.newPassword);
  }

  // OAuth-only accounts (no local password yet): new password + confirmation, no "current password".
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit(LIMITS.passwordWrite)
  @Post('password/set')
  setPassword(@CurrentUser() user: any, @Body() dto: SetPasswordDto) {
    return this.passwords.setPassword(user.id, dto.newPassword, dto.confirmPassword);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  async me(@CurrentUser() user: any) {
    const dbUser = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    return UserMapper.toDto(dbUser);
  }
}
