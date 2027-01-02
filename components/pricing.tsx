'use client';
import { useEffect,useState } from 'react';
import Link from 'next/link';
import { Check, Sparkles } from 'lucide-react';
import { pricingPlans } from '@/lib/plans';
import { readPoster } from '@/lib/series';
import { track } from '@/lib/analytics';
import { selectPlan, pendingCheckout, rememberCheckout, readAccount } from '@/lib/purchase';
import { creditRestorePolicy } from '@/lib/generation-policy';

export function Pricing({compact=false}:{compact?:boolean}){
  const [account,setAccount] = useState<{paymentsEnabled:boolean;account:{frozen?:boolean}|null}>();
  const [resume,setResume]=useState(false);
  const [failed,setFailed] = useState(false);
  const [notice,setNotice] = useState('');
  const [pending,setPending] = useState(false);
  useEffect(() => {
    if (compact) {
      track('pricing_view');
      const url = new URL(location.href);
      const result = url.searchParams.get('checkout');
      if (result === 'success' || result === 'cancelled') {
        track(result === 'success' ? 'checkout_return' : 'checkout_cancel');
        try {
          const attempt = sessionStorage.getItem('moss-checkout-start');
          if (result === 'success' && attempt) rememberCheckout(attempt);
          sessionStorage.removeItem('moss-checkout-start');
        } catch { /* No local storage */ }
        setNotice(result === 'cancelled' ? 'Checkout cancelled. Choose a plan whenever you’re ready.' : 'Check your account for payment confirmation before purchasing again.');
        url.searchParams.delete('checkout');
        history.replaceState(history.state,'',url);
      }
    }
    let alive = true;
    const refresh = async () => {
      try {
        const data = await readAccount();
        if (!alive) return;
        setAccount(data);
        if (compact) { const draft=readPoster(data.account?.id);setResume(!!draft && !draft.intent); }
        setFailed(false);
        setPending(Boolean(pendingCheckout() || data.account?.paymentPending));
        if (data.account?.checkoutGranted) setNotice('Payment confirmed. Your credits have been applied.');
      } catch { if (alive) setFailed(true); }
    };
    void refresh();
    // Bound the delayed-webhook check. Manual refresh remains available afterwards.
    const timers = compact && pendingCheckout() ? [3000,12000,30000].map(delay => window.setTimeout(() => {
      if (pendingCheckout()) window.dispatchEvent(new Event('moss-account-change'));
    }, delay)) : [];
    window.addEventListener('moss-account-change',refresh);
    window.addEventListener('focus',refresh);
    return () => { alive=false; timers.forEach(clearTimeout); window.removeEventListener('moss-account-change',refresh); window.removeEventListener('focus',refresh); };
  },[compact]);
  return <section className={`pricing-section ${compact?'compact':''}`} id="pricing"><div className="section-heading"><div><span className="eyebrow">SIMPLE, USEFUL CREDITS</span><h2>Choose how much room you need.</h2></div><span className="muted">{creditRestorePolicy}</span></div>
    {resume && !failed && <div className="pricing-message"><Link href="/json-layout/#resume">Return to your poster draft →</Link> · Check your balance before generating.</div>}
    {(notice || pending || failed) && <div className="pricing-message" role="status">
      {failed ? 'Could not check your account.' : pending ? 'Waiting for payment confirmation. Please do not pay twice.' : notice}
      {' '}<Link href="/account/">Check account</Link>{' '}
      <button type="button" onClick={()=>window.dispatchEvent(new Event('moss-account-change'))}>Refresh</button>
    </div>}
    <div className="pricing-grid">{pricingPlans.map(plan=><article key={plan.id} className={`price-card ${plan.id==='monthly'?'featured':''} ${plan.id==='annual'?'annual':''}`}>{plan.badge&&<span className="price-badge">{plan.badge}</span>}<span className="eyebrow">{plan.eyebrow}</span><div className="price"><strong>{plan.priceLabel}</strong><span>{plan.unit}</span></div><h3>{plan.amount}</h3><p>{plan.note}</p><ul>{plan.features.map(feature=><li key={feature}><Check size={13}/>{feature}</li>)}</ul>{plan.id==='free'?<Link className="price-cta" href="/#studio"><Sparkles size={14}/>{plan.cta}</Link>:<button className="price-cta" type="button" onClick={()=>selectPlan(plan.id,compact?'pricing':'home')} disabled={pending || failed || account?.account?.frozen || account?.paymentsEnabled!==true}>{plan.cta}</button>}</article>)}</div>{account?.paymentsEnabled===false&&<p className="pricing-message" role="status">New purchases are temporarily paused. Existing credits and billing management remain available in your account.</p>}<p className="pricing-fine">Prices are in USD. Taxes may apply. Subscription credits follow the stated billing cycle; one-time pack credits do not expire. See the <Link href="/refund/">Refund Policy</Link>.</p></section>}
