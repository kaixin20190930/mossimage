'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

type Metric = { event: string; events: number; visitors: number };
type Summary = {
  days: number;
  since: string;
  generatedAt: string;
  commerce?: {
    buyers: number;
    receipts: {entry:string;plan:string;paid:number;granted:number;refunded:number}[];
    freeDispatchUTC: {day:string;guest:number;starter:number;retries:number}[];
    starterDailyUTC: {day:string;observed:number;would_hold:number}[];
  };
  printableMenu?: {
    from: string; to: string; arrivals: number; visitors: number; submissions: number; accepted: number;
    completed: number; failed: number; unresolved: number; checkoutOpens: number;
    payments: Array<{ currency: string; orders: number; gross: number; refunded: number; net: number }>;
  };
  series?: { delivered:number; mature:number; repeated:number };
  totals: Metric[];
  daily: Array<Metric & { day: string }>;
  breakdowns: Array<Metric & { properties: Record<string, string> }>;
  generationFrequency: Array<{ bucket: string; visitors: number }>;
  generationOutcomes: Array<{ outcome: string; failure_reason: string | null; credit_action: string; attempts: number }>;
  generationReliability: { matured: number; completed: number; failed: number; unresolved: number; safety: number };
  recoveryV2Since: string | null;
  dailySnapshots: Array<{ day: string; generatedAt: string; metrics: Metric[] }>;
  gscDaily: Array<{ day: string; clicks: number; impressions: number; ctr: number; position: number }>;
  gscTopQueries: Array<{ query: string; clicks: number; impressions: number; position: number }>;
  gscLastSync: string | null;
  gscSync: {
    lastAttemptAt: string | null; lastSuccessAt: string | null; status: string;
    rowsWritten: number; totalsWritten: number; inspectedUrls: number;
    inspectionErrors: number; sitemapsChecked: number; lastError: string | null;
  };
  gscInspections: Array<{
    url: string; inspectedAt: string; verdict?: string; coverageState?: string;
    lastCrawlTime?: string; googleCanonical?: string; userCanonical?: string;
  }>;
  gscSitemaps: Array<{
    path: string; checkedAt: string; lastSubmitted?: string; lastDownloaded?: string;
    isPending?: boolean; errors?: string; warnings?: string;
  }>;
  editingInterest: { submissions: number; emails: number; style_change: number; selective_repaint: number; text_replacement: number; composition_change: number; other_choice: number };
};

const labels: Record<string, string> = {
  layout_view: 'Poster demo visible',
  layout_edit: 'Headline or illustration replaced',
  layout_move: 'Poster region adjusted',
  layout_render: 'Layout render requested',
  layout_login: 'Layout sign-in required',
  layout_return: 'Layout resumed',
  layout_cancel: 'Layout sign-in cancelled',
  layout_invalid: 'Layout validation failed',
  layout_reloaded: 'Layout image reloaded after failure',
  layout_next: 'Next show started',
  open_image: 'Original opened',
  studio_view: 'Studio opened',
  generate_submit: 'Generation submitted',
  generate_success: 'Generation completed',
  generate_fail: 'Generation not completed',
  verify_email_sent: 'Verification email sent',
  verify_success: 'Email verified',
  pricing_view: 'Pricing viewed',
  plan_click: 'Plan selected',
  checkout_open: 'Checkout opened',
  checkout_complete: 'Legacy return (unverified)',
  purchase_login: 'Sign-in opened for purchase',
  purchase_restored: 'Plan restored after sign-in',
  checkout_failed: 'Checkout creation failed',
  checkout_cancel: 'Cancelled checkout return',
  checkout_return: 'Returned from checkout (unconfirmed)',
  download_click: 'Download clicked',
  download_fetched: 'Download response received',
  download_started: 'Browser save requested',
  download_failed: 'Download failed',
  version_submit: 'Edited version submitted',
  studio_visible: 'Studio controls visible',
  prompt_try: 'Prompt example selected',
  upgrade_impression: 'Upgrade shown',
  upgrade_pack_click: 'Upgrade pack selected',
  upgrade_pricing_click: 'Upgrade pricing opened',
  generation_error_view: 'Generation recovery shown',
  generation_retry: 'Generation retried',
  refunded_retry_cta_view: 'Refunded retry CTA shown',
  uncertain_recheck_click: 'Uncertain job checked',
  verified_landing_view: 'Verified landing loaded',
  quick_start_eligible: 'Quick start eligible',
  quick_start_rendered: 'Quick start rendered',
  quick_start_view: 'Quick starts shown',
  quick_start_select: 'Quick start selected',
  editing_early_access_view: 'Editing early access viewed',
};

const funnel = [
  ['generate_submit', 'generate_success'],
  ['verify_email_sent', 'verify_success'],
  ['pricing_view', 'plan_click'],
  ['plan_click', 'checkout_open'],
  ['upgrade_impression', 'upgrade_pack_click'],
  ['upgrade_impression', 'upgrade_pricing_click'],
  ['refunded_retry_cta_view', 'generation_retry'],
  ['quick_start_eligible', 'quick_start_rendered'],
  ['quick_start_rendered', 'quick_start_select'],
] as const;

export function AnalyticsDashboard() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Summary>();
  const [status, setStatus] = useState('Loading anonymous funnel data…');

  const load = useCallback(async () => {
    setStatus('Loading anonymous funnel data…');
    try {
      const response = await fetch(`/api/analytics/summary/?days=${days}`, { credentials: 'same-origin' });
      if (response.status === 403) {
        setData(undefined);
        setStatus('Sign in with the administrator email address to view this report.');
        return;
      }
      if (!response.ok) throw new Error();
      setData(await response.json() as Summary);
      setStatus('');
    } catch {
      setData(undefined);
      setStatus('The report could not be loaded. Try again shortly.');
    }
  }, [days]);

  useEffect(() => {
    void load();
    window.addEventListener('moss-account-change', load);
    return () => window.removeEventListener('moss-account-change', load);
  }, [load]);

  const totals = useMemo(() => new Map(data?.totals.map(metric => [metric.event, metric]) || []), [data]);
  const failureGroups = useMemo(() => {
    const groups = new Map([
      ['Status uncertain', 0],
      ['Provider failure / refund', 0],
      ['Product access limit', 0],
      ['Cooldown', 0],
      ['Other', 0],
    ]);
    for (const row of data?.breakdowns || []) {
      if (row.event !== 'generate_fail') continue;
      const code = row.properties.errorCode || 'unknown';
      const group = code.includes('uncertain')
        ? 'Status uncertain'
        : code.includes('refunded') || code === 'generation_no_image_refunded' || code === 'generation_safety_refunded'
          ? 'Provider failure / refund'
          : ['sign_in_required', 'credits_exhausted', 'preview_limit', 'preview_requires_account', 'starter_limit', 'daily_budget_exhausted', 'preview_attempt_limit', 'account_frozen'].includes(code)
            ? 'Product access limit'
            : code === 'cooldown' ? 'Cooldown' : 'Other';
      groups.set(group, (groups.get(group) || 0) + row.events);
    }
    return [...groups.entries()].map(([label, events]) => ({ label, events })).filter(row => row.events > 0);
  }, [data]);
  const incompleteTotal = failureGroups.reduce((sum, row) => sum + row.events, 0);
  const syncStale = data?.gscSync.lastSuccessAt ? Date.now() - new Date(data.gscSync.lastSuccessAt).getTime() > 26 * 60 * 60 * 1000 : true;

  return <div className="analytics-dashboard">
    <div className="analytics-toolbar">
      <div>{[7, 30, 90].map(value => <button key={value} type="button" className={days === value ? 'active' : ''} onClick={() => setDays(value)}>{value} days</button>)}</div>
      <button type="button" onClick={() => void load()}>Refresh</button>
    </div>
    {status && <div className="analytics-empty"><p>{status}</p>{status.startsWith('Sign in') && <button type="button" onClick={() => window.dispatchEvent(new Event('moss-open-account'))}>Sign in</button>}</div>}
    {data && <>
      {data.commerce && <section className="analytics-funnel">
        <h2>Verified initial purchases and starter grants</h2>
        <p>Signed payments since receipt tracking began. {data.commerce.buyers} distinct buyers in the order window. Returns alone confirm no payment.</p>
        {data.commerce.receipts.map(row => <p key={row.entry + row.plan} role={row.paid > row.granted ? 'alert' : undefined}>
          {row.entry==='empty_next_show'?'Next show · out of credits':row.entry} · {row.plan} · {row.paid} paid · {row.granted} credited · {row.refunded || 0} fully refunded
          {row.paid > row.granted && ' · Check missing credits'}
        </p>)}
        {data.commerce.freeDispatchUTC.map(row => <p key={'calls'+row.day}>{row.day} UTC · {row.guest} guest calls · {row.starter} starter calls · {row.retries} retries included</p>)}
        <p>Starter observation only, UTC. No grants withheld. Days without usable signals are omitted.</p>
        {data.commerce.starterDailyUTC.map(row => <p key={row.day}>{row.day} · {row.observed} observed · {row.would_hold} candidates</p>)}
      </section>}
      {data.printableMenu && <section className="analytics-funnel">
        <h2>PrintableMenu poster funnel</h2>
        <p className="analytics-note">{data.printableMenu.from} – {data.printableMenu.to}. Same-browser attribution lasts seven days from a tagged landing. Landing requests include reloads. Generations count eligible daily-specials submissions from the server, including pending jobs. Payments are initial Checkout orders confirmed paid by Stripe, grouped by currency. Client success-page events are excluded.</p>
        <div>{[
          ['Landing requests', data.printableMenu.arrivals], ['Referred browsers', data.printableMenu.visitors],
          ['Eligible poster submissions', data.printableMenu.submissions], ['Accepted jobs', data.printableMenu.accepted],
          ['Completed', data.printableMenu.completed], ['Confirmed failures', data.printableMenu.failed],
          ['Unresolved', data.printableMenu.unresolved], ['Checkout sessions created', data.printableMenu.checkoutOpens],
        ].map(([label, count]) => <article key={label}><span>{label}</span><strong>{count}</strong></article>)}</div>
        <p>Completion / eligible submissions: {data.printableMenu.completed} / {data.printableMenu.submissions}. Pending jobs remain visible in this denominator.</p>
        <div>{data.printableMenu.payments.map(row => <article key={row.currency}><span>{row.currency.toUpperCase()} · {row.orders} paid orders</span><strong>{(row.net / 100).toFixed(2)}</strong><small>Gross {(row.gross / 100).toFixed(2)} · refunds {(row.refunded / 100).toFixed(2)}</small></article>)}</div>
      </section>}
      <p className="analytics-note">Anonymous first-party events since {data.since}. “People” counts distinct browser IDs; no email, prompt, image, or IP is stored. Recovery and rendered-step metrics use the new definition only from {data.recoveryV2Since ? new Date(data.recoveryV2Since).toLocaleString() : 'the first new event'}; do not compare them directly with the legacy October funnel.</p>
      {data.series && <section className="analytics-funnel">
        <h2>Gig posters · 7-day reuse</h2>
        <p className="analytics-note">First observed custom poster loads by browser in retained history. Counts explicit next shows with a changed headline or illustration. Sample fills, revisions and task recoveries are excluded. Shared devices and missing signals can affect counts. Payments are reported separately.</p>
        <div>
          <article><span>Custom poster loaded</span><strong>{data.series.delivered}</strong></article>
          <article><span>Under 7 days</span><strong>{data.series.delivered-data.series.mature}</strong></article>
          <article><span>Next theme loaded within 7 days</span><strong>{data.series.mature ? (100*data.series.repeated/data.series.mature).toFixed(1)+'%' : 'Pending'}</strong><small>{data.series.repeated} / {data.series.mature} mature browsers</small></article>
        </div>
      </section>}
      <div className="analytics-metrics">{Object.entries(labels).map(([event, label]) => {
        const metric = totals.get(event);
        return <article key={event}><span>{label}</span><strong>{metric?.events || 0}</strong><small>{metric?.visitors || 0} people</small></article>;
      })}</div>
      <section className="analytics-funnel">
        <h2>Why generations did not complete</h2>
        <p className="analytics-note">These are client-side incomplete flows, not 1:1 provider or model failures. Authentication, quota, cooldown, and unresolved polling are separated below.</p>
        <div>{failureGroups.map(row => <article key={row.label}><span>{row.label}</span><strong>{row.events}</strong><small>{incompleteTotal ? (row.events / incompleteTotal * 100).toFixed(1) : '0.0'}% of incomplete events</small></article>)}</div>
      </section>
      <section className="analytics-funnel">
        <h2>Step conversion</h2>
        <div>{funnel.map(([from, to]) => {
          const start = totals.get(from)?.visitors || 0;
          const end = totals.get(to)?.visitors || 0;
          const rate = start ? Math.min(100, end / start * 100) : 0;
          return <article key={`${from}-${to}`}><span>{labels[from]} → {labels[to]}</span><strong>{rate.toFixed(1)}%</strong><small>{end} / {start} people</small></article>;
        })}</div>
      </section>
      <section className="analytics-funnel">
        <h2>Successful generations per person</h2>
        <div>{data.generationFrequency.map(row => <article key={row.bucket}><span>{row.bucket} successful {row.bucket === '1' ? 'generation' : 'generations'}</span><strong>{row.visitors}</strong><small>anonymous browser IDs</small></article>)}</div>
      </section>
      <section className="analytics-funnel">
        <h2>Image-editing early access</h2>
        <p className="analytics-note">Deduplicated by browser ID. Optional addresses are encrypted and are not shown in this report.</p>
        <div><article><span>Valid submissions</span><strong>{data.editingInterest.submissions || 0}</strong><small>independent browser IDs</small></article><article><span>Invitation emails</span><strong>{data.editingInterest.emails || 0}</strong><small>encrypted addresses</small></article><article><span>Style change</span><strong>{data.editingInterest.style_change || 0}</strong></article><article><span>Selective repaint</span><strong>{data.editingInterest.selective_repaint || 0}</strong></article><article><span>Text replacement</span><strong>{data.editingInterest.text_replacement || 0}</strong></article><article><span>Composition change</span><strong>{data.editingInterest.composition_change || 0}</strong></article><article><span>Other</span><strong>{data.editingInterest.other_choice || 0}</strong></article></div>
      </section>
      <section className="analytics-breakdowns">
        <h2>Generation reliability</h2>
        <p className="analytics-note">Server-side requests from the current measurement version, excluding requests less than 30 minutes old. Product access limits are not included.</p>
        {(() => {
          const metric = data.generationReliability;
          const resolved = metric.completed + metric.failed;
          const successRate = resolved ? metric.completed / resolved * 100 : 0;
          const failureRate = metric.matured ? metric.failed / metric.matured * 100 : 0;
          const unresolvedRate = metric.matured ? metric.unresolved / metric.matured * 100 : 0;
          return <div className="analytics-metrics">
            <article><span>Matured sample</span><strong>{metric.matured}</strong><small>30+ minutes old</small></article>
            <article><span>Confirmed success rate</span><strong>{successRate.toFixed(1)}%</strong><small>{metric.completed} completed / {resolved} resolved</small></article>
            <article><span>True upstream failure rate</span><strong>{failureRate.toFixed(1)}%</strong><small>{metric.failed} confirmed failures</small></article>
            <article><span>Unresolved rate</span><strong>{unresolvedRate.toFixed(1)}%</strong><small>{metric.unresolved} unresolved</small></article>
            <article><span>Safety blocks</span><strong>{metric.safety}</strong><small>reported separately</small></article>
          </div>;
        })()}
      </section>
      <section className="analytics-breakdowns">
        <h2>Generation outcomes</h2>
        <p className="analytics-note">Request-level server records written before contacting the provider. Owner identifiers are not exposed in this report.</p>
        {data.generationOutcomes.length > 0 ? <table><thead><tr><th>Outcome</th><th>Reason</th><th>Credit</th><th>Attempts</th></tr></thead><tbody>{data.generationOutcomes.map(row => <tr key={`${row.outcome}-${row.failure_reason}-${row.credit_action}`}><td>{row.outcome.replaceAll('_', ' ')}</td><td>{row.failure_reason?.replaceAll('_', ' ') || '—'}</td><td>{row.credit_action}</td><td>{row.attempts}</td></tr>)}</tbody></table> : <p className="analytics-note">No write-ahead generation records in this window yet.</p>}
      </section>
      <section className="analytics-breakdowns">
        <h2>Search Console</h2>
        <div className={`analytics-health ${syncStale || data.gscSync.status === 'failed' ? 'warning' : ''}`}>
          <strong>{data.gscSync.status === 'never' ? 'Waiting for first sync' : `Sync ${data.gscSync.status.replaceAll('_', ' ')}`}</strong>
          <span>Last success: {data.gscSync.lastSuccessAt ? new Date(data.gscSync.lastSuccessAt).toLocaleString() : 'none'}</span>
          <span>{data.gscSync.rowsWritten} query rows · {data.gscSync.totalsWritten} daily totals · {data.gscSync.inspectedUrls} URLs inspected</span>
          {data.gscSync.lastError && <small>{data.gscSync.lastError}</small>}
        </div>
        <p className="analytics-note">Final Google Search data, refreshed daily with a three-day reporting delay. Daily totals are queried separately from privacy-filtered query details.</p>
        {data.gscDaily.length > 0 && <table><thead><tr><th>Date</th><th>Clicks</th><th>Impressions</th><th>CTR</th><th>Average position</th></tr></thead><tbody>{data.gscDaily.map(row => <tr key={row.day}><td>{row.day}</td><td>{row.clicks}</td><td>{row.impressions}</td><td>{(row.ctr * 100).toFixed(1)}%</td><td>{row.position.toFixed(1)}</td></tr>)}</tbody></table>}
        <h3>Top queries</h3>
        {data.gscTopQueries.length > 0 ? <table><thead><tr><th>Query</th><th>Clicks</th><th>Impressions</th><th>Average position</th></tr></thead><tbody>{data.gscTopQueries.map(row => <tr key={row.query}><td>{row.query || '(anonymous query)'}</td><td>{row.clicks}</td><td>{row.impressions}</td><td>{row.position.toFixed(1)}</td></tr>)}</tbody></table> : <p className="analytics-note">No Search Console rows have been stored yet.</p>}
      </section>
      <section className="analytics-breakdowns">
        <h2>Google index status</h2>
        <p className="analytics-note">Latest indexed-version result from the URL Inspection API. This is not a live-page test.</p>
        {data.gscInspections.length > 0 ? <table><thead><tr><th>URL</th><th>Verdict</th><th>Coverage</th><th>Last crawl</th></tr></thead><tbody>{data.gscInspections.map(row => <tr key={row.url}><td><a href={row.url}>{new URL(row.url).pathname}</a></td><td>{row.verdict || 'Unknown'}</td><td>{row.coverageState || 'Unknown'}</td><td>{row.lastCrawlTime ? new Date(row.lastCrawlTime).toLocaleString() : '—'}</td></tr>)}</tbody></table> : <p className="analytics-note">No URL inspections have been stored yet.</p>}
        <h3>Sitemaps</h3>
        {data.gscSitemaps.length > 0 ? <table><thead><tr><th>Sitemap</th><th>Last downloaded</th><th>Errors</th><th>Warnings</th></tr></thead><tbody>{data.gscSitemaps.map(row => <tr key={row.path}><td>{row.path}</td><td>{row.lastDownloaded ? new Date(row.lastDownloaded).toLocaleString() : '—'}</td><td>{row.errors || '0'}</td><td>{row.warnings || '0'}</td></tr>)}</tbody></table> : <p className="analytics-note">No sitemap status has been stored yet.</p>}
      </section>
      <section className="analytics-breakdowns">
        <h2>Daily snapshots</h2>
        <p className="analytics-note">Immutable daily funnel summaries stored in the existing Durable Object. {data.dailySnapshots.length} snapshot{data.dailySnapshots.length === 1 ? '' : 's'} in this window.</p>
      </section>
      {data.breakdowns.length > 0 && <section className="analytics-breakdowns"><h2>Breakdowns</h2><table><thead><tr><th>Event</th><th>Properties</th><th>Events</th><th>People</th></tr></thead><tbody>{data.breakdowns.map((row, index) => <tr key={`${row.event}-${index}`}><td>{labels[row.event] || row.event}</td><td>{Object.entries(row.properties).map(([key, value]) => `${key}: ${value}`).join(' · ')}</td><td>{row.events}</td><td>{row.visitors}</td></tr>)}</tbody></table></section>}
    </>}
  </div>;
}
