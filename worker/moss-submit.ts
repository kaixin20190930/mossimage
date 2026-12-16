export class MossApiError extends Error {
  constructor(
    message: string,
    readonly status: number | undefined,
    readonly code: string,
    readonly uncertain: boolean,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

type MossImageInput = {
  model: string;
  prompt: string;
  width: number;
  height: number;
  seed?: number;
  steps: number;
  guidanceScale: number;
  promptEnhance?: boolean;
};

type MossImageResponse = {
  data?: Array<{ url?: unknown }>;
  created?: number;
};

const endpoint = 'https://api.mosi.cn/v1/images/generations';

export async function generateMossImage(apiKey: string, input: MossImageInput) {
  if (!apiKey) throw new MossApiError('Missing MOSS API key', undefined, 'configuration', false, false);
  if (input.prompt.length > 4000) throw new MossApiError('The official MOSS API accepts prompts up to 4,000 characters.', 400, 'prompt_too_long', false, false);

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: input.model,
        prompt: input.prompt,
        prompt_enhance: input.promptEnhance === true,
        size: `${input.width}x${input.height}`,
        n: 1,
        response_format: 'url',
        output_watermark: { enabled: false },
        ...(input.seed === undefined ? {} : { seed: input.seed }),
        num_inference_steps: input.steps,
        guidance_scale: input.guidanceScale,
      }),
      signal: AbortSignal.timeout(10 * 60 * 1000),
    });
  } catch {
    // A timeout or connection loss can happen after the provider accepted a
    // paid synchronous request. Never retry this condition automatically.
    throw new MossApiError('The official MOSS request has an uncertain outcome.', undefined, 'network_uncertain', true, false);
  }

  let body: MossImageResponse & { error?: { code?: string; message?: string }; message?: string } = {};
  try { body = await response.json() as typeof body; }
  catch {
    throw new MossApiError('The official MOSS response could not be read.', response.status, 'invalid_response', response.ok, false);
  }

  if (!response.ok) {
    const code = body.error?.code || `http_${response.status}`;
    const retryable = response.status === 429;
    const uncertain = response.status >= 500 && !['upstream_invalid_result', 'prompt_enhancement_incomplete'].includes(code);
    throw new MossApiError(body.error?.message || body.message || `Official MOSS API HTTP ${response.status}`, response.status, code, uncertain, retryable);
  }

  const image = body.data?.[0]?.url;
  if (typeof image !== 'string' || !image || new URL(image).protocol !== 'https:') {
    throw new MossApiError('The official MOSS API returned no usable image.', 502, 'no_usable_image', false, false);
  }
  return { image, created: body.created };
}
