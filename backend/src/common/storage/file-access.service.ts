import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import { env } from '../../config/env';

/**
 * Short-lived, tamper-proof capability tokens for private files — the local-provider equivalent of an S3 presigned URL.
 * token = "<expiryEpochSeconds>.<base64url HMAC-SHA256(secret, `${assetId}.${expiry}`)>"
 * The token is bound to ONE asset and expires; it carries no file path, so it cannot be used for path traversal.
 */
@Injectable()
export class FileAccessService {
  private secret(): string {
    return env.fileUrlSecret || crypto.createHash('sha256').update(`multihub-file-url:${env.jwtAccessSecret}`).digest('hex');
  }

  sign(assetId: string, ttlSeconds = 3600, now = Date.now()): string {
    const exp = Math.floor(now / 1000) + ttlSeconds;
    return `${exp}.${this.mac(assetId, exp)}`;
  }

  verify(assetId: string, token: string | undefined, now = Date.now()): boolean {
    if (!token) return false;
    const [expRaw, sig] = token.split('.');
    const exp = Number(expRaw);
    if (!Number.isInteger(exp) || !sig || exp < Math.floor(now / 1000)) return false;
    const expected = Buffer.from(this.mac(assetId, exp));
    const given = Buffer.from(sig);
    return expected.length === given.length && crypto.timingSafeEqual(expected, given);
  }

  private mac(assetId: string, exp: number): string {
    return crypto.createHmac('sha256', this.secret()).update(`${assetId}.${exp}`).digest('base64url');
  }
}
