import { identity, signValue, verifyJob } from '../lib/server';
import type { Env } from './env';

const name = '__Host-moss-preview';

// Only the browser holds the random secret. Job URLs contain its derived ID.
export function previewSession(request: Request, env: Env, create = false) {
  const existing = request.headers.get('cookie')?.match(/(?:^|;\s*)__Host-moss-preview=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (!existing && !create) return undefined;
  const secret = existing || signValue(crypto.randomUUID(), 'preview-cookie', env);
  return {
    id: 'guest-' + signValue(secret, 'preview-owner', env),
    cookie: name + '=' + secret + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=3900',
  };
}

export function verifyAccess(request: Request, env: Env, accountId?: string, image = false) {
  const token = new URL(request.url).searchParams.get('token') || '';
  const guest = previewSession(request, env)?.id;
  const prefix = image ? 'preview:' : '';
  const owners = [accountId, guest, identity(request, env)];
  for (const owner of owners) {
    if (!owner) continue;
    try { return verifyJob(token, prefix + owner, env); }
    catch { /* Also accept unexpired, legacy IP-bound tokens. */ }
  }
  throw new Error('Invalid job');
}
