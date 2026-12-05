import { BadRequestException, ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { UserMapper } from '../../../common/mappers/user.mapper';
import { GoogleProfile } from '../strategies/google.strategy';
import { env } from '../../../config/env';

/**
 * Connect / disconnect a Google account for the CURRENTLY signed-in user (Account Settings → Social).
 * Linking is explicit: the signed-in user asks for a short-lived link token, Google proves which Google account is
 * being connected, and the callback attaches THAT Google identity to THAT user — regardless of email address.
 */
@Injectable()
export class GoogleLinkHandler {
  constructor(private prisma: PrismaService, private jwt: JwtService) {}

  createLinkToken(userId: string): Promise<string> {
    return this.jwt.signAsync({ sub: userId, purpose: 'link-google' }, { secret: env.jwtAccessSecret, expiresIn: '10m' });
  }

  async verifyLinkToken(token: string): Promise<string> {
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string; purpose: string }>(token, { secret: env.jwtAccessSecret });
      if (payload.purpose !== 'link-google') throw new Error('wrong purpose');
      return payload.sub;
    } catch {
      throw new UnauthorizedException('The link request expired. Go back to Account Settings and try connecting again.');
    }
  }

  async link(userId: string, profile: GoogleProfile) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Account not found');
    if (user.googleId && user.googleId !== profile.googleId) {
      throw new ConflictException('A different Google account is already connected. Disconnect it first, then connect the new one.');
    }
    const other = await this.prisma.user.findUnique({ where: { googleId: profile.googleId } });
    if (other && other.id !== userId) throw new ConflictException('That Google account is already connected to another MultiHub account.');

    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id: userId },
        data: {
          googleId: profile.googleId,
          googleEmail: profile.email,
          googleName: [profile.firstName, profile.lastName].filter(Boolean).join(' ') || null,
          googlePicture: profile.avatarUrl ?? null,
          googleLinkedAt: user.googleLinkedAt ?? new Date(),
          authProvider: user.password ? 'BOTH' : 'GOOGLE',
          // Google verified this address; if it is the account's own email, the account is verified too.
          ...(profile.email.toLowerCase() === user.email.toLowerCase() ? { isEmailVerified: true } : {}),
        },
      });
      if (!user.googleId) {
        await tx.outboxEvent.create({
          data: { aggregateType: 'User', aggregateId: userId, eventType: 'UserLinkedGoogleEvent', payload: { userId, email: u.email, googleEmail: profile.email }, topic: 'user.google.linked', component: 'durable' },
        });
      }
      return u;
    });
    return UserMapper.toDto(updated);
  }

  async unlink(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Account not found');
    if (!user.googleId) throw new BadRequestException('No Google account is connected.');
    // Never strand the user: without a password, Google is their only way in.
    if (!user.password) throw new BadRequestException('Set a password first (Account Settings → Password). Otherwise you would be locked out of your account.');

    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id: userId },
        data: { googleId: null, googleEmail: null, googleName: null, googlePicture: null, googleLinkedAt: null, authProvider: 'EMAIL' },
      });
      await tx.outboxEvent.create({
        data: { aggregateType: 'User', aggregateId: userId, eventType: 'UserUnlinkedGoogleEvent', payload: { userId, email: u.email }, topic: 'user.google.unlinked', component: 'durable' },
      });
      return u;
    });
    return UserMapper.toDto(updated);
  }

  async social(userId: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return {
      hasPassword: !!u.password,
      google: {
        enabled: env.googleOAuthConfigured,
        linked: !!u.googleId,
        email: u.googleEmail,
        name: u.googleName,
        picture: u.googlePicture,
        linkedAt: u.googleLinkedAt,
        canDisconnect: !!u.googleId && !!u.password,
      },
    };
  }
}
