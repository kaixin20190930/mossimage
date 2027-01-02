'use client';

import type { seriesEvents } from './series-events';
export type FunnelEvent =
  | typeof seriesEvents[number]
  | 'preview_recovered'
  | 'preview_recovery_failed'
  | 'studio_view'
  | 'generate_submit'
  | 'generate_success'
  | 'image_loaded'
  | 'image_load_failed'
  | 'generate_fail'
  | 'verify_email_sent'
  | 'verify_success'
  | 'pricing_view'
  | 'plan_click'
  | 'checkout_open'
  | 'purchase_login'
  | 'purchase_restored'
  | 'checkout_failed'
  | 'checkout_cancel'
  | 'checkout_return'
  | 'download_click'
  | 'download_fetched'
  | 'download_started'
  | 'download_failed'
  | 'version_submit'
  | 'studio_visible'
  | 'prompt_try'
  | 'upgrade_impression'
  | 'upgrade_pack_click'
  | 'upgrade_pricing_click'
  | 'generation_error_view'
  | 'generation_retry'
  | 'refunded_retry_cta_view'
  | 'uncertain_recheck_click'
  | 'verified_landing_view'
  | 'quick_start_eligible'
  | 'quick_start_rendered'
  | 'quick_start_view'
  | 'quick_start_select'
  | 'editing_early_access_view';

let memoryVisitorId = '';

export function visitorId() {
  if (memoryVisitorId) return memoryVisitorId;
  try {
    const stored = window.localStorage.getItem('moss_visitor_id');
    if (stored && /^[0-9a-f-]{36}$/.test(stored)) return (memoryVisitorId = stored);
    const created = crypto.randomUUID();
    window.localStorage.setItem('moss_visitor_id', created);
    return (memoryVisitorId = created);
  } catch {
    return (memoryVisitorId = crypto.randomUUID());
  }
}

export function track(event: FunnelEvent, properties?: Record<string, string | number | boolean | null>) {
  try {
    const payload = JSON.stringify({ event, visitorId: visitorId(), properties });
    if (navigator.sendBeacon) {
      const sent = navigator.sendBeacon('/api/analytics/', new Blob([payload], { type: 'application/json' }));
      if (sent) return;
    }
    void fetch('/api/analytics/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
      credentials: 'same-origin',
    }).catch(() => undefined);
  } catch {
    // Analytics must never interrupt a product action.
  }
}
