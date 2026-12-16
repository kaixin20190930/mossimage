import { timingSafeEqual } from 'node:crypto';
import { signValue } from '../lib/server';
import type { Env } from './env';
import { stateCall } from './state';

const lifetime = 7 * 86400000;
const cookieName = 'moss_printablemenu';

export function printableMenuReferral(request: Request, env: Env, now = Date.now()) {
  const cookie = (request.headers.get('cookie') || '').split(';').map(part => part.trim()).find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  if (!cookie) return null;
  const parts = cookie.split('.');
  if (parts.length !== 3) return null;
  const [id, issued, signature] = parts;
  if (!/^[0-9a-f-]{36}$/.test(id || '') || !/^\d{13}$/.test(issued || '') || !/^[a-f0-9]{64}$/.test(signature || '')) return null;
  const created = Number(issued);
  if (created > now || now - created >= lifetime) return null;
  const expected = signValue(`${id}.${issued}`, 'printablemenu-referral', env);
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  return { id, created, visitorHash: signValue(id, 'printablemenu-visitor', env) };
}

export async function recordPrintableMenuArrival(request: Request, env: Env, response: Response) {
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.pathname !== '/' || url.searchParams.get('utm_source') !== 'printablemenu' || response.status !== 200 || !response.headers.get('content-type')?.includes('text/html')) return response;
  const now = Date.now();
  const referral = printableMenuReferral(request, env, now) || { id: crypto.randomUUID(), created: now, visitorHash: '' };
  referral.visitorHash ||= signValue(referral.id, 'printablemenu-visitor', env);
  try {
    await stateCall(env, '/analytics/record', { event: 'printablemenu_arrival', visitorHash: referral.visitorHash, properties: {} });
  } catch {
    console.error(JSON.stringify({ event: 'printablemenu_arrival_record_failed' }));
    return response;
  }
  const headers = new Headers(response.headers);
  const value = `${referral.id}.${referral.created}`;
  headers.append('Set-Cookie', `${cookieName}=${value}.${signValue(value, 'printablemenu-referral', env)}; Path=/; Max-Age=${Math.ceil((referral.created + lifetime - now) / 1000)}; Secure; HttpOnly; SameSite=Lax`);
  headers.set('Cache-Control', 'private, no-store');
  return new Response(response.body, { status: response.status, headers });
}
