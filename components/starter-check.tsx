'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';

type Widget = {
  render: (node: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};

export function StarterCheck({ sitekey, binding, onToken }: {
  sitekey: string; binding: string; onToken: (value: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const widget = (window as Window & { turnstile?: Widget }).turnstile;
    if (!ready || !widget || !container.current) return;
    const fail = () => { onToken(''); setFailed(true); };
    try {
      const id = widget.render(container.current, {
        sitekey, action: 'starter', cData: binding, size: 'flexible',
        callback: (token: string) => { setFailed(false); onToken(token); },
        'expired-callback': fail, 'error-callback': fail, 'timeout-callback': fail,
      });
      return () => widget.remove(id);
    } catch { fail(); }
  }, [ready, sitekey, binding, attempt, onToken]);
  return <div className="generation-notice">
    <p>Complete a quick check, then select Generate. No credit has been used.</p>
    <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
      onReady={() => setReady(true)} onError={() => setFailed(true)} />
    <div ref={container}/>
    {failed && <button type="button" onClick={() => {
      if (!ready) { window.location.reload(); return; }
      setFailed(false); setAttempt(n => n + 1);
    }}>{ready ? 'Retry verification' : 'Verification unavailable. Reload page'}</button>}
  </div>;
}
