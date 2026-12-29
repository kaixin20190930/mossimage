import type { Env } from './env';
import { signValue } from '../lib/server';

export async function verifyStarter(token: string, userId: string, env: Env) {
  if (!token || token.length > 2048 || !env.TURNSTILE_SECRET) return false;
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return false;
    const result = await response.json() as { success: boolean; hostname: string; action: string; cdata: string };
    return result.success === true && result.hostname === new URL(env.APP_ORIGIN).hostname
      && result.action === 'starter' && result.cdata === signValue(userId, 'starter-check', env);
  } catch { return false; }
}
