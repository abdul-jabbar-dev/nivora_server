import { createHash, timingSafeEqual } from 'crypto';
import { ENV } from '../env';

const digest = (value: string) => createHash('sha256').update(value).digest();

// The old default is public in the git history, and short values can be guessed.
const usable = () => ENV.ADMIN_SECRET.length >= 16 && ENV.ADMIN_SECRET !== 'admin_secret_12345';

export function adminFromRequest(request: any) {
  if (!usable()) return null;
  const sent = [
    request.headers['x-admin-secret'],
    request.headers['authorization']?.replace(/^Bearer /, ''),
  ];
  const ok = sent.some((v) => typeof v === 'string' && timingSafeEqual(digest(v), digest(ENV.ADMIN_SECRET)));
  return ok ? { id: 'admin', email: ENV.ADMIN_EMAIL, role: 'ADMIN' } : null;
}
