// Test-only entry. Never referenced by wrangler.jsonc or production bundles.
import app from '../worker/index';
import { GenerationState } from '../worker/state';
export class TestState extends GenerationState {
  private clock?: number;
  protected now() { return this.clock ?? Date.now(); }
  async fetch(request: Request) {
    if (new URL(request.url).pathname === '/test-clock') {
      this.clock = await request.json() as number;
      return Response.json({ ok: true });
    }
    return super.fetch(request);
  }
}
export default {
  ...app,
  fetch(request: Request, env: import('../worker/env').Env) {
    const assets = { fetch: async () => new Response('<!doctype html><title>Test landing</title>', { headers: { 'Content-Type': 'text/html' } }) } as unknown as Fetcher;
    return app.fetch(request, new URL(request.url).pathname === '/' ? { ...env, ASSETS: assets } : env);
  },
};
