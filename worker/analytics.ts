import { z } from 'zod';
import type { Env } from './env';
import { sessionAccount } from './account';
import { previewSession } from './preview-access';
import { identity, signValue } from '../lib/server';
import { stateCall } from './state';

import { seriesEvents,origins,versions } from '../lib/series-events';
const events = [
  ...seriesEvents,
  'preview_recovered', 'preview_recovery_failed',
  'studio_view',
  'generate_submit', 'generate_success', 'generate_fail',
  'image_loaded', 'image_load_failed',
  'verify_email_sent', 'verify_success', 'pricing_view',
  'plan_click', 'checkout_open',
  'purchase_login', 'purchase_restored', 'checkout_failed', 'checkout_cancel', 'checkout_return', 'download_click', 'download_fetched', 'download_started', 'download_failed', 'version_submit', 'studio_visible', 'prompt_try',
  'upgrade_impression', 'upgrade_pack_click', 'upgrade_pricing_click',
  'generation_error_view', 'generation_retry',
  'refunded_retry_cta_view', 'uncertain_recheck_click',
  'verified_landing_view', 'quick_start_eligible', 'quick_start_rendered',
  'quick_start_view', 'quick_start_select',
  'editing_early_access_view',
] as const;

const eventSchema = z.object({
  event: z.enum(events),
  visitorId: z.string().uuid(),
  properties: z.object({
    intentId: z.string().uuid().optional(),
    plan: z.enum(['pack', 'credit_pack', 'monthly', 'annual']).optional(),
    entry: z.enum(['home','pricing','preview','empty']).optional(),
    origin: z.enum(origins).optional(),
    edition: z.enum(versions).optional(),
    mode: z.enum(['text', 'layout']).optional(),
    size: z.enum(['square', 'portrait', 'landscape']).optional(),
    errorCode: z.enum([
      'credits_exhausted', 'starter_limit', 'starter_check', 'generation_failed_refunded',
      'generation_provider_failed_refunded', 'generation_safety_refunded',
      'generation_no_image_refunded', 'generation_status_uncertain',
      'generation_submit_uncertain', 'generation_poll_uncertain',
      'cooldown', 'daily_budget_exhausted', 'preview_attempt_limit',
      'account_frozen', 'sign_in_required', 'invalid_job',
      'generation_unavailable', 'generation_paused', 'preview_limit', 'preview_requires_account', 'unknown',
    ]).optional(),
    source: z.enum(['default', 'example', 'quick_start', 'shared', 'manual']).optional(),
    example: z.string().regex(/^[a-z0-9-]{1,64}$/).optional(),
  }).strict().optional(),
}).strict();

function sameOrigin(request: Request, env: Env) {
  return request.headers.get('origin') === env.APP_ORIGIN;
}

export async function recordAnalytics(request: Request, env: Env) {
  if (!sameOrigin(request, env)) return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  const length = Number(request.headers.get('content-length') || 0);
  if (length > 2048) return Response.json({ error: 'Payload too large.' }, { status: 413 });
  let input: z.infer<typeof eventSchema>;
  try {
    const body = await request.text();
    if (body.length > 2048) return Response.json({ error: 'Payload too large.' }, { status: 413 });
    input = eventSchema.parse(JSON.parse(body));
  }
  catch { return Response.json({ error: 'Invalid analytics event.' }, { status: 400 }); }
  const imageEvent = input.event === 'image_loaded' || input.event === 'image_load_failed';
  if (imageEvent !== Boolean(input.properties?.intentId)) {
    return Response.json({ error: 'Invalid task association.' }, { status: 400 });
  }
  const account = imageEvent ? await sessionAccount(request, env) : null;
  await stateCall(env, '/analytics/record', {
    event: input.event,
    visitorHash: signValue(input.visitorId, 'analytics-visitor', env),
    ...(imageEvent ? { owner: identity(request, env), previewOwner: previewSession(request, env)?.id, userId: account?.id } : {}),
    properties: input.properties || {},
  });
  return new Response(null, { status: 204 });
}

export async function analyticsSummary(request: Request, env: Env) {
  const current = await sessionAccount(request, env);
  if (!current || !env.ADMIN_EMAIL || current.email !== env.ADMIN_EMAIL.toLowerCase()) {
    return Response.json({ error: 'Not authorized.' }, { status: 403 });
  }
  const days = Math.floor(Math.min(90, Math.max(1, Number(new URL(request.url).searchParams.get('days')) || 30)));
  const params = new URL(request.url).searchParams;
  const from = params.has('from') ? Date.parse(params.get('from')!) : undefined;
  const to = params.has('to') ? Date.parse(params.get('to')!) : undefined;
  if ((from !== undefined && !Number.isFinite(from)) || (to !== undefined && !Number.isFinite(to)) || (from !== undefined && to !== undefined && (from >= to || to - from > 90 * 86400000))) return Response.json({ error: 'Invalid reporting window.' }, { status: 400 });
  if (new URL(request.url).searchParams.get('review') === 'legacy') {
    return Response.json(await stateCall(env, '/intent/review-list', {}), { headers: { 'Cache-Control': 'no-store' } });
  }
  return Response.json(await stateCall(env, '/analytics/summary', { days, referralFrom: from, referralTo: to }), {
    headers: { 'Cache-Control': 'no-store' },
  });
}
