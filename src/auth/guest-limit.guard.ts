import { CanActivate, ExecutionContext, HttpException, Injectable } from '@nestjs/common';

const WINDOW_MS = 10 * 60 * 1000;
const MAX = 10;
const hits = new Map<string, number[]>();

// Keeps one visitor from flooding the forms that work without a login.
// In memory: enough for a single server.
@Injectable()
export class GuestLimitGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    if (req.user) return true;
    const now = Date.now();
    if (hits.size > 10000) hits.clear();
    const key = `${req.ip} ${req.path}`;
    const recent = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
    if (recent.length >= MAX) throw new HttpException('Too many requests. Try again later.', 429);
    recent.push(now);
    hits.set(key, recent);
    return true;
  }
}
