import { ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Google OAuth guard that carries the account-LINKING token through Google's round trip as the OAuth `state`:
 *   /api/auth/google?linkToken=<jwt>   → state=<jwt> → Google → /api/auth/google/callback?state=<jwt>
 * No linkToken ⇒ a normal "Continue with Google" sign-in.
 */
@Injectable()
export class GoogleOAuthGuard extends AuthGuard('google') {
  getAuthenticateOptions(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    const linkToken = typeof req.query?.linkToken === 'string' ? req.query.linkToken : undefined;
    return { state: linkToken, prompt: 'select_account' };
  }
}
