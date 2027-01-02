import type { Env } from './env';
import { stateCall } from './state';
const NextResponse = Response;
import { FalSubmitError, submitImage } from './fal-submit';
import { generationSchema, sizes, validateLayout } from '../lib/generation';
import { acceptingGenerations, generationProvider, identity, signJob, signValue } from '../lib/server';
import { randomBytes } from 'node:crypto';
import { previewSession } from './preview-access';
import { verifyStarter } from './starter-check';
import { sessionAccount } from './account';
import { printableMenuReferral } from './referral';
export async function generate(request: Request, env: Env) {
  const origin = request.headers.get('origin');
  if (!origin || origin !== env.APP_ORIGIN) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  if (!acceptingGenerations(env)) return NextResponse.json({ code: 'generation_paused', error: 'New image generation is temporarily paused while the provider connection is being repaired. Existing images and account history remain available.' }, { status: 503 });
  if (!request.headers.get('content-type')?.includes('application/json')) return NextResponse.json({ error: 'JSON required.' }, { status: 415 });
  let input;
  try {
    const reader = request.body?.getReader(); if (!reader) throw new Error('Missing request body.');
    let bytes = 0; const chunks: Uint8Array[] = [];
    while (true) { const { done, value } = await reader.read(); if (done) break; bytes += value.length; if (bytes > 32768) { await reader.cancel(); throw new Error('Request is too large.'); } chunks.push(value); }
    const parsed = generationSchema.safeParse(JSON.parse(Buffer.concat(chunks).toString()));
    if (!parsed.success) throw new Error(parsed.error.issues[0].message);
    input = parsed.data;
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid input.' }, { status: 400 }); }
  const official = generationProvider(env) === 'moss';
  if (official && input.prompt.length > 4000) return NextResponse.json({ error: 'Shorten your prompt to 4,000 characters or fewer.' }, { status: 400 });
  if (official && !env.GENERATION_QUEUE) return NextResponse.json({ code: 'generation_paused', error: 'Generation is temporarily unavailable.' }, { status: 503 });
  if (official && input.seed === undefined) input.seed = crypto.getRandomValues(new Uint32Array(1))[0] % 2147483648;
  let owner: string;
  try { owner = identity(request, env); } catch { return NextResponse.json({ error: 'Client address could not be verified.' }, { status: 503 }); }
  const account = env.AUTH_ENABLED === 'true' ? await sessionAccount(request, env) : null;
  const layoutAccount = request.headers.get('X-Layout-Account');
  if (layoutAccount && layoutAccount !== account?.id) return NextResponse.json({ code:'sign_in_required', error:'Account changed. Review your layout before trying again.' },{status:401});
  const preview = env.AUTH_ENABLED === 'true' && !account;
  if (preview && input.mode === 'layout') return NextResponse.json({ code: 'preview_requires_account', error: 'Sign in to use JSON layout control and full-size canvases.' }, { status: 401 });
  if (input.mode === 'layout') {
    try { validateLayout(input.prompt, input.size); }
    catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid layout.' }, { status: 400 }); }
  }
  const { width, height } = preview ? { width: official ? 1024 : 512, height: official ? 1024 : 512 } : sizes[input.size];
  const reservationId = randomBytes(16).toString('hex');
  const intentId = input.intentId || crypto.randomUUID();
  const guest = preview && official ? previewSession(request, env, true) : undefined;
  const accessOwner = account?.id || guest?.id || owner;
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (guest) headers.set('Set-Cookie', guest.cookie);
  let providerRequestId: string | undefined;
  try {
    const referral = printableMenuReferral(request, env);
    const proof = request.headers.get('X-Starter-Check');
    const starterVerified = !!(account && proof && await verifyStarter(proof, account.id, env));
    const reservation = await stateCall<{ allowed: boolean; code?: string; remaining?: number; account?: unknown; providerRequestId?: string; outcome?: string }>(env, '/reserve', { owner, previewOwner: guest?.id, starterVerified, userId: account?.id, reservationId, intentId, pixels: width * height, referralVisitor: referral?.visitorHash, workflow: input.workflow });
    if (!reservation.allowed) {
      if (reservation.code === 'starter_check' && account) {
        return NextResponse.json({ code: 'starter_check', sitekey: env.TURNSTILE_SITE_KEY,
          binding: signValue(account.id, 'starter-check', env) }, { status: 403 });
      }
      if (reservation.code === 'duplicate_intent') {
        return NextResponse.json({
          intentId,
          ...(reservation.providerRequestId ? { token: signJob(reservation.providerRequestId, accessOwner, env) } : {}),
          code: 'generation_submit_uncertain', creditRestored: false,
          error: 'This generation request already exists. Check its status instead of submitting it again.',
        }, { status: 409, headers });
      }
      const messages: Record<string, string> = {
        cooldown: 'Please wait 30 seconds between generations.',
        free_limit: 'Your 3 daily generations have been used. Quota resets at 00:00 UTC.',
        preview_limit: 'You have used today’s free preview. Sign in for three starter images.',
        budget: 'Today’s community generation budget is used up. Please come back tomorrow.',
        credits: 'You have no image credits left. Choose a plan or credit pack to continue.',
        frozen: 'This account is temporarily unable to generate. Contact support.',
        auth: 'Sign in to use your image credits.',
        attempts: 'This browser network has reached today’s preview attempt limit. Please try again tomorrow.',
      };
      const codes: Record<string, string> = {
        cooldown: 'cooldown',
        free_limit: 'starter_limit',
        preview_limit: 'preview_limit',
        budget: 'daily_budget_exhausted',
        credits: 'credits_exhausted',
        frozen: 'account_frozen',
        auth: 'sign_in_required',
        attempts: 'preview_attempt_limit',
      };
      return NextResponse.json({ code: codes[reservation.code || ''] || 'generation_unavailable', error: messages[reservation.code || ''] || 'Generation is unavailable.' }, { status: reservation.code === 'auth' ? 401 : 429, headers: { 'Retry-After': reservation.code === 'cooldown' ? '30' : '3600' } });
    }
    if (generationProvider(env) === 'moss') {
      const requestId = `moss-${crypto.randomUUID()}`;
      await stateCall(env, '/submission/link', {
        intentId, reservationId, requestId, provider: 'moss', preview, prompt: input.prompt,
        mode: input.mode, size: input.size, seed: input.seed,
      });
      providerRequestId = requestId;
      await env.GENERATION_QUEUE!.send({
        intentId, reservationId, requestId, owner: guest?.id || owner, userId: account?.id, preview,
        prompt: input.prompt, mode: input.mode, size: input.size, width, height,
        seed: input.seed, steps: input.steps ?? 50, guidanceScale: input.guidanceScale ?? 3,
      });
      providerRequestId = requestId;
      const updated = reservation.account as { starterCredits?: number; subscriptionCredits?: number; packCredits?: number } | undefined;
      const remaining = updated ? (updated.starterCredits || 0) + (updated.subscriptionCredits || 0) + (updated.packCredits || 0) : reservation.remaining;
      return NextResponse.json({ intentId, token: signJob(requestId, accessOwner, env), remaining, account: reservation.account, preview }, { status: 202, headers });
    }
    const result = await submitImage(env.FAL_KEY!, {
      prompt: input.prompt,
      image_size: { width, height },
      seed: input.seed,
      num_images: 1,
      num_inference_steps: input.steps ?? 50,
      guidance_scale: input.guidanceScale ?? 3,
      enable_prompt_expansion: input.mode === 'text',
      enable_safety_checker: true,
      output_format: 'png',
    });
    providerRequestId = result.request_id;
    await stateCall(env, '/submission/link', {
      intentId, reservationId, requestId: result.request_id, provider: 'fal', preview, prompt: input.prompt,
      mode: input.mode, size: input.size, seed: input.seed,
    });
    console.info(JSON.stringify({ event: 'generation_submitted', requestId: result.request_id, pixels: width * height }));
    const updated = reservation.account as { starterCredits?: number; subscriptionCredits?: number; packCredits?: number } | undefined;
    const remaining = updated ? (updated.starterCredits || 0) + (updated.subscriptionCredits || 0) + (updated.packCredits || 0) : reservation.remaining;
    return NextResponse.json({ intentId, token: signJob(result.request_id, accessOwner, env), remaining, account: reservation.account, preview }, { status: 202, headers });
  } catch (error) {
    if (providerRequestId || (error instanceof FalSubmitError && error.uncertain)) {
      await stateCall(env, '/intent/uncertain', { intentId, requestId: providerRequestId, reason: providerRequestId ? 'link_uncertain' : 'submit_uncertain' }).catch(() => undefined);
      console.error(JSON.stringify({ event: 'generation_submit_uncertain', intentId }));
      return NextResponse.json({
        intentId,
        ...(providerRequestId ? { token: signJob(providerRequestId, accessOwner, env) } : {}),
        code: 'generation_submit_uncertain', creditRestored: false,
        error: 'The provider may have received this request. Check this generation again before submitting another one.',
      }, { status: 502, headers });
    }
    if (account) await stateCall(env, '/job/refund', { reservationId }).catch(() => undefined);
    else if (preview) await stateCall(env, '/preview/refund', { reservationId }).catch(() => undefined);
    await stateCall(env, '/intent/resolve', { intentId, outcome: 'provider_failed_refunded', reason: 'provider_http_failure', creditAction: 'restored' }).catch(() => undefined);
    console.error(JSON.stringify({ event: 'generation_submit_failed', intentId }));
    return NextResponse.json(account
      ? { intentId, code: 'generation_provider_failed_refunded', creditRestored: true, error: 'The generation service is unavailable. Your image credit has been restored.' }
      : { intentId, code: 'generation_provider_failed_refunded', creditRestored: true, error: 'Generation failed. This preview did not count toward your daily limit. Please try again.' }, { status: 502 });
  }
}
