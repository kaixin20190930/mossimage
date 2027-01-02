'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { UserRound, X } from 'lucide-react';
import Link from 'next/link';
import { track, visitorId } from '@/lib/analytics';

import { loadSelection, saveSelection, readAccount, rememberCheckout, pendingCheckout, type Selection } from '@/lib/purchase';
import { clearPoster } from '@/lib/series';
import { paidPlans } from '@/lib/plans';

type Account = {
  id: string;
  frozen?: boolean;
  paymentPending?: boolean;
  email: string;
  plan: string;
  starterCredits: number;
  subscriptionCredits: number;
  packCredits: number;
  stripeCustomerId: string | null;
};

type AccountResponse = {
  authEnabled: boolean;
  paymentsEnabled: boolean;
  account: Account | null;
};

const dialogId = 'moss-account-dialog';
const focusableSelector = 'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

export function AccountMenu() {
  const [data, setData] = useState<AccountResponse>();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);

  const [selection, setSelection] = useState<Selection>();
  const purchaseLock = useRef(false);
  const attempt = useRef('');
  const active = useRef<Selection | undefined>(undefined);
  const accountId = useRef<string | undefined>(undefined);
  const revision = useRef(0);

  const clear = useCallback((reason?: 'checkout' | React.SyntheticEvent) => {
    if (!accountId.current) window.dispatchEvent(new Event('moss-login-cancel'));
    if (reason !== 'checkout') window.dispatchEvent(new Event('moss-checkout-stop'));
    saveSelection();
    active.current = undefined;
    attempt.current = '';
    setSelection(undefined);
    setOpen(false);
    setCode('');
    setEmail('');
    setSent(false);
    setMessage('');
  }, []);

  const refresh = useCallback(async () => {
    const id = ++revision.current;
    try {
      const current: AccountResponse = await readAccount();
      if (id !== revision.current) return;
      if (accountId.current && accountId.current !== current.account?.id) {
        clearPoster();
        clear();
        rememberCheckout();
        try { sessionStorage.removeItem('moss-checkout-start'); } catch { /* Optional */ }
      }
      accountId.current = current.account?.id;
      setData(current);
      return current;
    } catch { return undefined; }
  }, [clear]);

  const checkout = useCallback(async (choice: Selection, current: AccountResponse) => {
    if (purchaseLock.current || choice.expires <= Date.now()) return;
    if (!current.account || current.account.frozen || current.account.paymentPending || pendingCheckout() || !current.paymentsEnabled) {
      setOpen(true);
      setMessage('Purchases are unavailable. Check your account and try again later.');
      return;
    }
    purchaseLock.current = true;
    setBusy(true);
    setMessage('');
    const { plan, entry } = choice;
    attempt.current ||= crypto.randomUUID();
    try {
      const response = await fetch('/api/billing/checkout/', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan, attempt: attempt.current, entry, accountId: current.account.id,
          ...(choice.tags?.edition==='next' ? { series:'next_show' } : {}) }),
      });
      const body = await response.json();
      if (!response.ok || !body.url) throw new Error(body.error || 'Checkout could not be opened.');
      track('checkout_open', { plan, entry,...choice.tags });
      try { sessionStorage.setItem('moss-checkout-start', attempt.current); } catch { /* Optional */ }
      clear('checkout');
      window.location.assign(body.url);
    } catch (error) {
      track('checkout_failed', { plan, entry,...choice.tags });
      setOpen(true);
      setMessage(error instanceof Error ? error.message : 'Check your connection and try again.');
    } finally {
      purchaseLock.current = false;
      setBusy(false);
    }
  }, [clear]);

  useEffect(() => {
    const choose = async (choice: Selection, restoring = false) => {
      if (purchaseLock.current) return;
      active.current = choice;
      attempt.current = '';
      setMessage('');
      setSelection(choice);
      const current = await refresh();
      if (active.current !== choice) return;
      if (!current || !current.authEnabled || !current.paymentsEnabled || current.account?.frozen) {
        clear();
        setOpen(true);
        setMessage('Checkout unavailable. Refresh your account or try again later.');
        return;
      }
      if (current.account && !restoring) return checkout(choice, current);
      if (current.account) { clear(); return; }
      if (!saveSelection(choice)) setMessage('Keep this tab open. If you reload, please select the plan again.');
      setOpen(true);
      if (!restoring) track('purchase_login', { plan: choice.plan, entry: choice.entry });
    };
    const stored = loadSelection();
    if (stored) void choose(stored, true);
    else void refresh();
    const buy = (event: Event) => void choose((event as CustomEvent<Selection>).detail);
    const show = () => { void refresh(); setOpen(true); };
    const update = () => void refresh();
    window.addEventListener('moss-buy', buy);
    window.addEventListener('moss-open-account', show);
    window.addEventListener('moss-account-change', update);
    window.addEventListener('focus', update);
    return () => {
      window.removeEventListener('moss-buy', buy);
      window.removeEventListener('moss-open-account', show);
      window.removeEventListener('moss-account-change', update);
      window.removeEventListener('focus', update);
    };
  }, [refresh, clear, checkout]);

  useEffect(() => {
    if (!selection) return;
    const timeout = setTimeout(clear, Math.max(0, selection.expires - Date.now()));
    return () => clearTimeout(timeout);
  }, [selection, clear]);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    const focusable = () => Array.from(dialog?.querySelectorAll<HTMLElement>(focusableSelector) || []);
    requestAnimationFrame(() => focusable()[0]?.focus());

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!busy) clear();
        return;
      }
      if (event.key !== 'Tab') return;
      const elements = focusable();
      if (!elements.length) return;
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
      else triggerRef.current?.focus();
    };
  }, [open, busy, clear]);

  if (!data?.authEnabled) return open ? <p role="alert">Sign-in unavailable. Refresh to try again.</p> : null;
  const selected = paidPlans.find(p => p.id === selection?.plan);
  const credits = data.account
    ? data.account.starterCredits + data.account.subscriptionCredits + data.account.packCredits
    : 0;

  async function request(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/auth/request/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const body = await response.json() as { error?: string; debugCode?: string };
      if (!response.ok) throw new Error(body.error);
      const choice = active.current;
      track('verify_email_sent', choice ? { plan: choice.plan, entry: choice.entry } : undefined);
      setSent(true);
      if (body.debugCode) setCode(body.debugCode);
      setMessage('Check your email for a six-digit code.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not send the code.');
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/auth/verify/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code, visitorId: visitorId() }),
      });
      const body = await response.json() as { error?: string; starterGranted?: boolean; account?: Account };
      if (!response.ok) throw new Error(body.error);
      const choice = active.current;
      track('verify_success', choice ? { plan: choice.plan, entry: choice.entry } : undefined);
      if (body.starterGranted) {
        track('quick_start_eligible');
        if (!choice) window.dispatchEvent(new Event('moss-welcome'));
      }
      setSent(false);
      setCode('');
      setEmail('');
      setMessage('');
      const current = await refresh();
      window.dispatchEvent(new Event('moss-account-change'));
      if (!choice || choice !== active.current || choice.expires <= Date.now()) { clear(); return; }
      saveSelection();
      if (body.account?.id && current?.account && current.account.id !== body.account.id) { clear(); return; }
      if (!current?.account || !current.paymentsEnabled || current.account.frozen) {
        setMessage('Signed in. Check your account before continuing to checkout.');
        return;
      }
      track('purchase_restored', { plan: choice.plan, entry: choice.entry });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await fetch('/api/auth/logout/', { method: 'POST' });
    clearPoster();
    clear();
    rememberCheckout();
    try { sessionStorage.removeItem('moss-checkout-start'); } catch { /* Optional */ }
    setData(previous => previous ? { ...previous, account: null } : previous);
    setSent(false);
    setCode('');
    window.dispatchEvent(new Event('moss-account-change'));
  }

  async function portal() {
    setBusy(true);
    const response = await fetch('/api/billing/portal/', { method: 'POST' });
    const body = await response.json() as { url?: string; error?: string };
    if (body.url) window.location.assign(body.url);
    else setMessage(body.error || 'Billing management is unavailable.');
    setBusy(false);
  }

  return <>
    <button
      ref={triggerRef}
      className={`account-trigger ${data.account && credits < 5 ? 'credits-low' : ''}`}
      type="button"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={dialogId}
      onClick={() => setOpen(true)}
    >
      <UserRound size={14}/>{data.account ? `${credits} credits` : 'Sign in · 3 free'}
    </button>
    {open && <div className="account-backdrop" role="presentation" onMouseDown={event => { if (!busy && event.target === event.currentTarget) clear(); }}>
      <section
        ref={dialogRef}
        id={dialogId}
        className="account-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-title"
        aria-busy={busy}
      >
        <button className="dialog-close" type="button" aria-label="Close account dialog" disabled={busy} onClick={clear}><X size={17}/></button>
        {data.account && selected && selection ? <>
          <span className="eyebrow">YOUR SELECTION</span>
          <h2 id="account-title">{selected.name}</h2>
          <p>{selected.amount}. {selected.id === 'pack' ? 'One payment. Credits never expire.' : 'Renews automatically until cancelled.'}</p>
          <p>{data.account.email}</p>
          {message && <p role="alert">{message}</p>}
          <button type="button" className="account-primary" disabled={busy || !data.paymentsEnabled || data.account.frozen || data.account.paymentPending}
            onClick={() => void checkout(selection, data)}>Continue to checkout · {selected.priceLabel}{selected.unit || ' once'}</button>
          <button type="button" className="account-secondary" disabled={busy} onClick={clear}>Cancel</button>
        </> : data.account ? <>
          <span className="eyebrow">YOUR ACCOUNT</span>
          <h2 id="account-title">Ready when inspiration arrives.</h2>
          <p className="account-email">{data.account.email}</p>
          <div className="credit-total"><strong>{credits}</strong><span>images available</span></div>
          <dl className="credit-breakdown">
            <div><dt>Plan</dt><dd>{data.account.plan}</dd></div>
            <div><dt>Subscription</dt><dd>{data.account.subscriptionCredits}</dd></div>
            <div><dt>Starter</dt><dd>{data.account.starterCredits}</dd></div>
            <div><dt>Credit pack</dt><dd>{data.account.packCredits}</dd></div>
          </dl>
          {message && <p role="alert" className="form-message">{message}</p>}
          <Link className="account-primary account-link" href="/account/" onClick={clear}>My images and credits</Link>
          {data.account.stripeCustomerId && <button className="account-primary" type="button" onClick={portal} disabled={busy}>Manage billing</button>}
          <button className="account-secondary" type="button" onClick={signOut} disabled={busy}>Sign out</button>
        </> : <>
          <span className="eyebrow">THREE IMAGES TO BEGIN</span>
          <h2 id="account-title">{selected ? 'Sign in to continue with ' + selected.name : 'Sign in to your studio'}</h2>
          <p>Sign in by email. Eligible new accounts receive three starter images.</p>
          {!sent ? <form onSubmit={request}>
            <label htmlFor="account-email">Email address</label>
            <input id="account-email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)}/>
            <button className="account-primary" disabled={busy}>{busy ? 'Sending…' : 'Send sign-in code'}</button>
          </form> : <form onSubmit={verify}>
            <label htmlFor="account-code">Six-digit code</label>
            <input id="account-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ''))}/>
            <button className="account-primary" disabled={busy}>{busy ? 'Checking…' : 'Sign in'}</button>
            <button type="button" className="account-secondary" disabled={busy} onClick={request}>Resend code</button>
            <button type="button" className="account-secondary" disabled={busy} onClick={() => { setSent(false); setCode(''); setMessage(''); }}>Use another email</button>
          </form>}
          {message && <p role="status" className="form-message">{message}</p>}
        </>}
      </section>
    </div>}
  </>;
}
