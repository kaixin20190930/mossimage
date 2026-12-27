import type { Env, GenerationQueueMessage } from './env';
import { generateMossImage, MossApiError } from './moss-submit';
import { savePreview } from './preview';
import { stateCall } from './state';

async function restoreCredit(env: Env, job: GenerationQueueMessage) {
  await stateCall(env, job.userId ? '/job/refund' : '/preview/refund', { requestId: job.requestId });
}

async function complete(env: Env, job: GenerationQueueMessage, image: string) {
  let resultImage = image;
  if (job.userId && env.GENERATIONS) {
    const source = await fetch(image);
    if (!source.ok || !source.body) throw new Error('Image download failed');
    const key = `${job.userId}/${encodeURIComponent(job.requestId)}.png`;
    await env.GENERATIONS.put(key, source.body, { httpMetadata: { contentType: source.headers.get('content-type') || 'image/png' } });
    await stateCall(env, '/generation/complete', { requestId: job.requestId, imageKey: key, seed: job.seed });
    resultImage = `/api/account/generations/image/?id=${encodeURIComponent(job.requestId)}`;
  } else {
    if (!job.userId) resultImage = await savePreview(env, job, image);
    await stateCall(env, '/generation/complete', { requestId: job.requestId, seed: job.seed });
  }
  await stateCall(env, '/job/complete', { requestId: job.requestId });
  await stateCall(env, '/intent/resolve', { requestId: job.requestId, outcome: 'completed', creditAction: 'consumed', resolutionSource: 'moss_queue' });
  await stateCall(env, '/result', { requestId: job.requestId, result: { status: 'COMPLETED', image: resultImage, seed: job.seed } });
}

export async function consumeGenerationBatch(batch: MessageBatch<GenerationQueueMessage>, env: Env) {
  for (const message of batch.messages) {
    const job = message.body;
    let image: string | undefined;
    try {
      const claim = await stateCall<{ claimed: boolean; budgetExceeded?: boolean; output?: { image: string } }>(env, '/official/claim', { requestId: job.requestId });
      if (claim.output) { await complete(env, job, claim.output.image); message.ack(); continue; }
      if (claim.budgetExceeded) throw new MossApiError('Free generation budget reached', 429, 'daily_budget_exhausted', false, false);
      if (!claim.claimed) { message.ack(); continue; }
      const result = await generateMossImage(env.MOSS_API_KEY || '', {
        model: env.MOSS_MODEL_ID || 'moss-image-sft-1.0',
        prompt: job.prompt,
        width: job.width,
        height: job.height,
        seed: job.seed,
        steps: job.steps,
        guidanceScale: job.guidanceScale,
        // Prompt enhancement can rewrite quoted text and layout JSON. Keep it
        // off for the first official-provider release.
        promptEnhance: false,
      });
      image = result.image;
      await stateCall(env, '/official/output', { requestId: job.requestId, image, preview: !job.userId });
      await complete(env, job, image);
      message.ack();
    } catch (error) {
      if (error instanceof MossApiError && error.retryable && message.attempts < 3) {
        await stateCall(env, '/official/retry', { requestId: job.requestId });
        message.retry({ delaySeconds: 60 * message.attempts });
        continue;
      }
      if (!(error instanceof MossApiError) || error.uncertain || (image && error.code !== 'preview_unavailable')) {
        await stateCall(env, '/intent/uncertain', { requestId: job.requestId, reason: 'official_api_uncertain' }).catch(() => undefined);
        await stateCall(env, '/result', { requestId: job.requestId, result: { status: 'IN_PROGRESS', code: 'generation_status_uncertain', creditRestored: false, error: 'The official API may still be processing this image. Support must reconcile it before another charge is attempted.' } }).catch(() => undefined);
        message.ack();
        continue;
      }
      await restoreCredit(env, job);
      const safety = error.code === 'safety_guardrail_blocked';
      const code = safety ? 'generation_safety_refunded'
        : error.code === 'daily_budget_exhausted' ? 'daily_budget_exhausted' : 'generation_provider_failed_refunded';
      const reason = safety ? 'This request was blocked by the safety checker.' : 'Generation failed.';
      const credit = job.userId ? 'Your credit was restored.' : 'This preview did not count toward your daily limit.';
      await stateCall(env, '/intent/resolve', { requestId: job.requestId, outcome: safety ? 'safety_refunded' : 'official_api_failed_refunded', reason: error.code, creditAction: 'restored', resolutionSource: 'moss_queue' });
      await stateCall(env, '/result', { requestId: job.requestId, result: { status: 'FAILED', code, creditRestored: true, error: `${reason} ${credit}` } });
      message.ack();
    }
  }
}
