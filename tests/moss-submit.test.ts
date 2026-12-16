import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMossImage, MossApiError } from '../worker/moss-submit';

test('official MOSS adapter sends the documented SFT payload without a watermark', async () => {
  const original = globalThis.fetch;
  let captured: Record<string, unknown> | undefined;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(input), 'https://api.mosi.cn/v1/images/generations');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer test-key');
    captured = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return Response.json({ data: [{ url: 'https://assets.example/result.png' }] });
  }) as typeof fetch;
  try {
    const result = await generateMossImage('test-key', {
      model: 'moss-image-sft-1.0', prompt: 'A bilingual menu', width: 1024, height: 1024,
      seed: 42, steps: 50, guidanceScale: 3,
    });
    assert.equal(result.image, 'https://assets.example/result.png');
    assert.deepEqual(captured, {
      model: 'moss-image-sft-1.0', prompt: 'A bilingual menu', prompt_enhance: false,
      size: '1024x1024', n: 1, response_format: 'url', output_watermark: { enabled: false },
      seed: 42, num_inference_steps: 50, guidance_scale: 3,
    });
  } finally { globalThis.fetch = original; }
});

test('official MOSS adapter rejects overlong prompts before spending provider credit', async () => {
  await assert.rejects(
    () => generateMossImage('test-key', { model: 'moss-image-sft-1.0', prompt: 'x'.repeat(4001), width: 512, height: 512, steps: 50, guidanceScale: 3 }),
    (error: unknown) => error instanceof MossApiError && error.code === 'prompt_too_long' && !error.uncertain,
  );
});

test('official MOSS adapter marks network loss as uncertain and does not request retry', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => { throw new Error('socket lost'); }) as typeof fetch;
  try {
    await assert.rejects(
      () => generateMossImage('test-key', { model: 'moss-image-sft-1.0', prompt: 'test', width: 512, height: 512, steps: 50, guidanceScale: 3 }),
      (error: unknown) => error instanceof MossApiError && error.uncertain && !error.retryable,
    );
  } finally { globalThis.fetch = original; }
});
