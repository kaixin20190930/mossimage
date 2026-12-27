import { identity, signJob, verifyJob } from '../lib/server';
import type { Env, GenerationQueueMessage } from './env';
import { MossApiError } from './moss-submit';

export async function savePreview(env: Env, job: GenerationQueueMessage, image: string) {
  const url = new URL(image);
  if (env.GENERATIONS && url.origin === 'https://img.mosi.cn') {
    // Retry only the original file. Never resubmit the paid generation.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
        if (!response.ok || Number(response.headers.get('content-length')) > 10_000_000) continue;
        const png = new Uint8Array(await response.arrayBuffer());
        if (png.length < 45 || png.length > 10_000_000 ||
            ![137,80,78,71,13,10,26,10].every((v,i) => png[i] === v) ||
            ![73,69,78,68,174,66,96,130].every((v,i) => png[png.length - 8 + i] === v)) continue;
        await env.GENERATIONS.put(`preview/${job.requestId}.png`, png, { httpMetadata: { contentType: 'image/png' } });
        const token = signJob(job.requestId, 'preview:' + job.owner, env);
        return '/api/generate/preview/?token=' + encodeURIComponent(token);
      } catch { /* Transient fetch or storage failure. */ }
    }
  }
  throw new MossApiError('Preview unavailable', 502, 'preview_unavailable', false, false);
}

export async function previewImage(request: Request, env: Env) {
  const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
  let id: string;
  try {
    const token = new URL(request.url).searchParams.get('token') || '';
    id = verifyJob(token, 'preview:' + identity(request, env), env);
    if (!/^moss-[0-9a-f-]{36}$/.test(id)) throw new Error();
  } catch { return new Response(null, { status: 403, headers }); }
  const object = await env.GENERATIONS?.get(`preview/${id}.png`);
  if (!object || object.uploaded.getTime() + 3600000 <= Date.now()) return new Response(null, { status: 410, headers });
  return new Response(object.body, { headers: { ...headers, 'Content-Type': 'image/png', 'Content-Length': String(object.size) } });
}
