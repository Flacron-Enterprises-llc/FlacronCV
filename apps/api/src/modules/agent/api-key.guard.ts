import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiKeyScope, ApiKeysService } from './api-keys.service';

export const API_KEY_SCOPE = 'apiKeyScope';
/** The scope a route needs. */
export const RequireScope = (scope: ApiKeyScope) => SetMetadata(API_KEY_SCOPE, scope);

/** Per-key request budget (in-process; the API runs one task). */
const PER_KEY_LIMIT = 60;
const WINDOW_MS = 60_000;

/**
 * Authenticates agent tool calls with a personal API key, sent as `x-api-key: fcv_…`
 * or `Authorization: Bearer fcv_…`. Sets `request.user` to the key's owner (role `user`,
 * never admin), so every downstream service check — ownership, plan limits, quotas,
 * kill-switches — runs exactly as for that user in the app.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(
    private readonly keys: ApiKeysService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const header = req.headers['x-api-key'];
    const auth = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const key = (typeof header === 'string' ? header.trim() : '') || bearer;
    if (!key) throw new UnauthorizedException('Missing API key. Send it in the x-api-key header.');

    const principal = await this.keys.verify(key);
    if (!principal) throw new UnauthorizedException('Invalid or revoked API key.');

    const needed = this.reflector.getAllAndOverride<ApiKeyScope | undefined>(API_KEY_SCOPE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (needed && !principal.scopes.includes(needed)) {
      throw new ForbiddenException({ message: `This API key lacks the ${needed} scope.`, code: 'INSUFFICIENT_SCOPE' });
    }

    const now = Date.now();
    const w = this.windows.get(principal.keyId);
    if (!w || now - w.start >= WINDOW_MS) {
      this.windows.set(principal.keyId, { start: now, count: 1 });
      if (this.windows.size > 10_000) this.windows.clear();
    } else if (++w.count > PER_KEY_LIMIT) {
      throw new HttpException(
        { message: 'API key rate limit exceeded. Try again in a minute.', code: 'RATE_LIMITED' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    req.user = { uid: principal.uid, role: 'user', apiKeyId: principal.keyId, viaApiKey: true };
    return true;
  }
}
