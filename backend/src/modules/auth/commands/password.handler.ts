import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { UserMapper } from '../../../common/mappers/user.mapper';
import { RefreshTokenHandler } from './refresh-token.handler';

export const BCRYPT_ROUNDS = 12; // same cost the rest of the auth code uses

/**
 * Local-password management, with a hard line between the two cases (the backend enforces it, not the UI):
 *   • SET    — the account has NO local password yet (created through Google). No "current password" exists, so none is asked for.
 *              Proof of account control is the authenticated session (a valid access token minted by Google sign-in / login) on an ACTIVE account.
 *   • CHANGE — the account already has a local password: the current one must be supplied and verified.
 * Setting a password never touches googleId / googleEmail, so Google sign-in keeps working (authProvider becomes BOTH).
 */
@Injectable()
export class PasswordHandler {
  constructor(private prisma: PrismaService, private refresh: RefreshTokenHandler) {}

  async setPassword(userId: string, newPassword: string, confirmPassword: string) {
    if (newPassword !== confirmPassword) throw new BadRequestException('Passwords do not match');
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Account not found');
    if (user.status !== 'ACTIVE') throw new ForbiddenException('This account cannot change its password');
    if (user.password) throw new ConflictException('This account already has a password — use "Change password" instead');

    const hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    // Conditional write: only succeeds while the password is STILL empty, so a duplicate / concurrent request (or a request racing a
    // normal password change) can never overwrite an existing password.
    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, password: null },
      data: { password: hash, authProvider: user.googleId || user.authProvider === 'GOOGLE' ? 'BOTH' : user.authProvider },
    });
    if (count === 0) throw new ConflictException('This account already has a password — use "Change password" instead');
    return this.finish(userId);
  }

  async changePassword(userId: string, currentPassword: string | undefined, newPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Account not found');
    if (user.status !== 'ACTIVE') throw new ForbiddenException('This account cannot change its password');
    if (!user.password) throw new ConflictException('This account has no password yet — use "Set password" instead');
    if (!currentPassword) throw new BadRequestException('Enter your current password');
    if (!(await bcrypt.compare(currentPassword, user.password))) throw new BadRequestException('Current password is incorrect');
    if (await bcrypt.compare(newPassword, user.password)) throw new BadRequestException('Choose a password different from your current one');

    await this.prisma.user.update({ where: { id: userId }, data: { password: await bcrypt.hash(newPassword, BCRYPT_ROUNDS) } });
    return this.finish(userId);
  }

  /** A password change invalidates every session; hand THIS device a fresh one so the user is not bounced to login. */
  private async finish(userId: string) {
    const updated = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    await this.prisma.refreshToken.updateMany({ where: { userId }, data: { revoked: true } });
    const session = await this.refresh.issue(updated);
    return { user: UserMapper.toDto(updated), ...session };
  }
}
