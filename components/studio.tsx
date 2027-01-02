'use client';

import Image from 'next/image';
import Link from 'next/link';
import { StarterCheck } from './starter-check';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ArrowDownToLine, Check, LoaderCircle, RotateCcw, SlidersHorizontal, Sparkles } from 'lucide-react';
import { layoutExample, sizes, validateLayout } from '@/lib/generation';
import { featuredImageById, featuredImages, type FeaturedImage } from '@/lib/featured-images';
import { readAccount, pendingCheckout, selectPlan } from '@/lib/purchase';
import { layoutJSON, clearPoster, readPoster, storePoster, core, edition, type Draft, type Origin, type Poster, type SeriesTags } from '@/lib/series';
import { paidPlans } from '@/lib/plans';
import { track } from '@/lib/analytics';
import { menuPosterReturn, readMenuPoster } from '@/lib/menu-poster';

const examples = featuredImages.filter(image => image.featured);
const quickStarts = ['bilingual-menu', 'jazz-poster', 'botanical-poster', 'product-showcase', 'g25', 'g29']
  .map(id => featuredImageById(id)).filter((image): image is FeaturedImage => Boolean(image));

type ErrorCode =
  | 'credits_exhausted' | 'starter_limit' | 'generation_failed_refunded'
  | 'generation_provider_failed_refunded' | 'generation_safety_refunded' | 'generation_no_image_refunded'
  | 'generation_status_uncertain' | 'generation_submit_uncertain' | 'generation_poll_uncertain'
  | 'cooldown' | 'daily_budget_exhausted' | 'preview_attempt_limit'
  | 'account_frozen' | 'sign_in_required' | 'preview_limit' | 'preview_requires_account' | 'invalid_job'
  | 'starter_check' | 'generation_unavailable' | 'generation_paused' | 'unknown';

type GenerationBody = {
  intentId?: string;
  sitekey?: string;
  binding?: string;
  token?: string;
  remaining?: number;
  account?: { plan?: 'free' | 'monthly' | 'annual'; starterCredits?: number; subscriptionCredits?: number; packCredits?: number };
  status?: string;
  image?: string;
  seed?: number;
  code?: ErrorCode;
  error?: string;
  creditRestored?: boolean;
  preview?: boolean;
};

type PendingGeneration = { intentId: string; series?:boolean; owner?:string; token?: string; preview?: boolean; started?: number };
const previewKey = 'moss-pending-preview';
const previewLifetime = 3600000;

function WaitTime({ started }: { started: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <span aria-live="off">Usually about 30 seconds · {Math.max(0, Math.floor((now - started) / 1000))}s elapsed</span>;
}
const pendingGenerationKey = 'moss-pending-generation';
const statusRetryDelays = [0, 2000, 4000, 8000];

type GenerationIssue = {
  kind: 'refunded' | 'uncertain' | 'generic';
  code: ErrorCode;
  message: string;
};

class GenerationRequestError extends Error {
  code: ErrorCode;
  creditRestored: boolean;

  constructor(body: GenerationBody, fallback: string) {
    super(body.error || fallback);
    this.code = body.code || 'unknown';
    this.creditRestored = body.creditRestored === true;
  }
}

type Editor = {
  output:string; poster?:Poster; previous?:Draft['previous']; origin:Origin; invalid:string;
  reset:()=>void; restore:(draft:Draft)=>void; edit:()=>void; setLocked:(value:boolean)=>void;
  next:(poster:Poster, previous:[string,string])=>void;
};
const pack = paidPlans.find(plan=>plan.id==='pack')!;
type Snapshot = { text:string; poster?:Poster; tags?:SeriesTags; size:keyof typeof sizes; seed:string };

export function Studio({editor}:{editor?:Editor} = {}) {
  const snapshot = useRef<Snapshot | undefined>(undefined);
  const signInRequested = useRef(false);
  const restored = useRef(false);
  const [notice,setNotice] = useState('');
  const recoveredImage=useRef('');
  const [buying,setBuying] = useState(false);
  const tags:SeriesTags|undefined = editor?.poster ? {
    origin:editor.origin,edition:edition(editor.poster,editor.previous),example:'night-jazz-v1'
  } : undefined;
  const [model, setModel] = useState<'sft' | 'base'>('sft');
  const [mode, setMode] = useState<'text' | 'layout'>(editor?'layout':'text');
  const [prompt, setPrompt] = useState(examples[0]?.prompt || '');
  const [rawLayout, setLayout] = useState(layoutExample);
  const layout = editor?.output ?? rawLayout;
  const [size, setSize] = useState<keyof typeof sizes>('square');
  const [seed, setSeed] = useState(editor ? '91452' : examples[0] ? String(examples[0].seed) : '');
  const [guidanceScale, setGuidanceScale] = useState(3);
  const [steps, setSteps] = useState(50);
  const [localOnlyPreset, setLocalOnlyPreset] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState<{ sitekey: string; binding: string; attempt: string }>();
  const [proof, setProof] = useState('');
  const checking = useRef(false);
  const recovering = useRef(false);
  const [accountError, setAccountError] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [reserved, setReserved] = useState(false);
  const [paymentsEnabled, setPaymentsEnabled] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const lastResult = useRef('');
  const lastSubmission = useRef('');
  const previousAccount = useRef<string | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [issue, setIssue] = useState<GenerationIssue>();
  const [output, setOutput] = useState<{ image: string; intentId: string; submitted?:Snapshot }>();
  const [delivery, setDelivery] = useState<'loading' | 'failed' | 'ready'>('ready');
  const [reload, setReload] = useState(0);
  const image = output?.image || '';
  const reportedImage = useRef<string | undefined>(undefined);
  const [resultSeed, setResultSeed] = useState<number>();
  const [remaining, setRemaining] = useState<number | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const waitingForPreview = (!!editor || signedIn === false) && !!image && delivery !== 'ready';
  const [previewExhausted, setPreviewExhausted] = useState(false);
  const [previewComplete, setPreviewComplete] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const [verifiedWelcome, setVerifiedWelcome] = useState(false);
  const [menuPoster, setMenuPoster] = useState(false);
  const [menuReturnHref, setMenuReturnHref] = useState('https://printablemenu.com/#menu-editor');
  const alive = useRef(true);
  const seen = useRef(new Set<string>());
  const pending = issue?.kind === 'uncertain';
  const safetyBlocked = issue?.kind === 'refunded' && issue.code === 'generation_safety_refunded';
  const empty = signedIn && remaining === 0;
  const canOffer = !accountError && !frozen && enabled && !busy && !pending && paymentsEnabled && !confirming && model === 'sft';
  const offer = canOffer && empty && !reserved && (!editor || (!issue && !waitingForPreview && !challenge && !error && !buying && !image));
  const guestOffer = !editor && canOffer && !waitingForPreview && signedIn === false && previewExhausted;
  const signature = JSON.stringify([mode, mode === 'text' ? prompt : layout, seed, size, steps, guidanceScale]);
  const generationSource = useRef<'default' | 'example' | 'quick_start' | 'shared' | 'manual'>('default');
  const pendingGeneration = useRef<PendingGeneration | undefined>(undefined);

  function currentUtcDay() {
    return new Date().toISOString().slice(0, 10);
  }

  function markPreviewUsed(used: boolean) {
    setPreviewExhausted(used);
    try { if (used) window.localStorage.setItem('moss-preview-day', currentUtcDay());
    else if (window.localStorage.getItem('moss-preview-day') === currentUtcDay()) window.localStorage.removeItem('moss-preview-day'); } catch { /* Memory only */ }
  }

  const saveDraft = (intent?:string) => {
    const owner=previousAccount.current;
    if (!editor?.poster || !owner) return 0;
    return storePoster({owner,origin:editor.origin,poster:editor.poster,previous:editor.previous,seed,size,intent});
  };

  const accountChanged = useEffectEvent((owner?:string)=>{
    if (!editor) return;
    if (previousAccount.current && previousAccount.current!==owner) {
      clearPoster(); editor.reset(); setNotice(''); setBuying(false); setSeed('91452');setMode('layout');
      snapshot.current=undefined;signInRequested.current=false;setDelivery('ready');
    }
    if (!restored.current) {
      restored.current=true;
      const pending=pendingGeneration.current;
      const saved=readPoster(owner);
      if (!saved && pending?.series && pending.owner!==owner) {
        savePending();setIssue(undefined);
      }
      if (saved && ((saved.intent && saved.intent===pending?.intentId) || (!pending && !saved.intent && location.hash==='#resume'))) {
        editor.restore(saved);setSeed(saved.seed);setSize(saved.size);
        generationSource.current='manual';
        setNotice('Your draft is back. Review it before generating.');
        if (saved.intent && pending) {
          snapshot.current={text:layoutJSON(saved.poster.fields,'',saved.poster),poster:saved.poster,seed:saved.seed,size:saved.size,
            tags:{origin:saved.origin,edition:'recovery',example:'night-jazz-v1'}};
        }
        track('layout_return',{origin:saved.origin,example:'night-jazz-v1',edition:'recovery'});
      } else if (location.hash==='#resume') setNotice('This draft is unavailable or expired. Your saved images are in your account.');
    }
    if (owner && signInRequested.current) {
      signInRequested.current=false;setNotice('Signed in. Review your layout and confirm to use one credit.');
      track('layout_return',tags);
    }
  });

  useEffect(()=>{
    if (!editor) return;
    editor.setLocked(busy || !!pending || buying);
  },[editor?.setLocked,busy,pending,signedIn,buying]);

  useEffect(()=>{
    if (!editor) return;
    const cancel=()=>{if (signInRequested.current) {signInRequested.current=false;setError('');track('layout_cancel',tags);}};
    const checkoutClosed=()=>setBuying(false);
    window.addEventListener('moss-login-cancel',cancel);
    window.addEventListener('pageshow',checkoutClosed);
    window.addEventListener('moss-checkout-stop',checkoutClosed);
    return ()=>{window.removeEventListener('pageshow',checkoutClosed);window.removeEventListener('moss-login-cancel',cancel);window.removeEventListener('moss-checkout-stop',checkoutClosed);};
  },[editor,tags]);

  useEffect(() => {
    alive.current = true;
    if (!editor) {
      const params = new URLSearchParams(window.location.search);
      const importedPoster = readMenuPoster(window.location.hash);
      const cfgParam = Number(params.get('cfg'));
      const stepsParam = Number(params.get('steps'));
      if (Number.isFinite(cfgParam) && cfgParam >= 1 && cfgParam <= 6) setGuidanceScale(cfgParam);
      if (Number.isInteger(stepsParam) && stepsParam >= 4 && stepsParam <= 50) setSteps(stepsParam);
      // shift and SLG are local ComfyUI controls. The hosted fal.ai endpoint
      // does not expose them, so shared links explain the boundary instead of
      // silently pretending those values were applied.
      setLocalOnlyPreset(params.has('shift') || params.has('slg'));
      const verified = params.get('verified') === '1';
      setVerifiedWelcome(verified);
      if (verified) track('verified_landing_view');
      if (params.has('verified')) {
        params.delete('verified');
        const query = params.toString();
        window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
      }
      if (params.get('model') === 'base') setModel('base');
      else if (params.get('model') === 'sft') setModel('sft');
      const selected = featuredImageById(params.get('example'));
      if (importedPoster) {
        generationSource.current = 'shared';
        setMenuPoster(true);
        setMenuReturnHref(menuPosterReturn(window.location.hash));
        setModel('sft');
        setMode('text');
        setPrompt(importedPoster);
        setSize('square');
        setSeed('');
        setGuidanceScale(3);
        setSteps(50);
        requestAnimationFrame(() => document.getElementById('studio')?.scrollIntoView());
      } else if (selected) {
        generationSource.current = 'example';
        setMode(selected.mode);
        setSize(selected.size);
        setSeed(String(selected.seed));
        if (selected.mode === 'layout') setLayout(selected.prompt);
        else setPrompt(selected.prompt);
      } else if (params.get('prompt')) {
        generationSource.current = 'shared';
        setMode('text');
        setPrompt(params.get('prompt') || '');
      } else if (params.get('layout')) {
        generationSource.current = 'shared';
        setMode('layout');
        setLayout(params.get('layout') || layoutExample);
      } else if (params.get('mode') === 'layout') {
        setMode('layout');
      }
      track('studio_view', { source: generationSource.current, ...(importedPoster ? { example: 'printablemenu-specials' } : {}) });
    } else {
      generationSource.current = 'example';
      track('studio_view',{mode:'layout',source:'example'});
    }
    try {
      const saved = JSON.parse(sessionStorage.getItem(pendingGenerationKey) || (editor ? null : localStorage.getItem(previewKey)) || 'null') as PendingGeneration | null;
      if (saved?.preview && (!saved.started || Date.now() - saved.started >= previewLifetime)) {
        sessionStorage.removeItem(pendingGenerationKey);
        localStorage.removeItem(previewKey);
      } else if (saved?.intentId && !(editor && saved.preview)) {
        pendingGeneration.current = saved;
        setIssue({ kind: 'uncertain', code: 'generation_status_uncertain', message: 'A generation from this tab is still being checked.' });
      }
    } catch { /* Storage is optional */ }

    let sequence = 0;
    const refreshAccount = async () => {
      const current = ++sequence;
      try {
        const [data, config] = await Promise.all([readAccount(), fetch('/api/config/').then(r => {
          if (!r.ok) throw new Error();
          return r.json();
        })]);
        if (!alive.current || current !== sequence) return;
        const user = data.account;
        if (previousAccount.current && previousAccount.current !== user?.id) {
          setOutput(undefined); setPrompt(examples[0].prompt); setLayout(layoutExample);
          setGuidanceScale(3); setSteps(50); setStatus(''); setResultSeed(undefined); setAdvanced(false);
          generationSource.current = 'default';
          setMode(editor?'layout':'text'); setSeed(''); setSize('square'); setVerifiedWelcome(false);
          setChallenge(undefined); setProof('');
          if (!pendingGeneration.current?.preview) { setIssue(undefined); savePending(); }
          setError(''); setMenuPoster(false);
          lastResult.current = ''; lastSubmission.current = '';
        }
        accountChanged(user?.id);
        previousAccount.current = user?.id ?? null;
        setAccountError(false);
        setEnabled(config.enabled === true);
        if (user) setError(value => value.startsWith('Sign in to use') ? '' : value);
        setSignedIn(Boolean(user));
        setFrozen(Boolean(user?.frozen));
        setReserved(user?.pendingJobs > 0);
        setPaymentsEnabled(data.paymentsEnabled === true);
        setConfirming(Boolean(pendingCheckout() || user?.paymentPending));
        if (!user) {
          setRemaining(null);
          try { setPreviewExhausted(localStorage.getItem('moss-preview-day') === currentUtcDay()); } catch { /* Memory only */ }
          return;
        }
        if (user.packCredits || user.subscriptionCredits) { setChallenge(undefined); setProof(''); }
        const credits = [user.starterCredits,user.subscriptionCredits,user.packCredits];
        if (!credits.every(n => Number.isSafeInteger(n) && n >= 0)) throw new Error();
        setRemaining(credits.reduce((a,b) => a+b,0));
        setPreviewExhausted(false);
        setPreviewComplete(false);
      } catch {
        if (alive.current && current === sequence) setAccountError(true);
      }
    };
    const welcome = () => { if (editor) return; setVerifiedWelcome(true); track('verified_landing_view'); };
    const visible = () => { if (!document.hidden) void refreshAccount(); };
    void refreshAccount();
    window.addEventListener('moss-welcome', welcome);
    window.addEventListener('moss-account-change', refreshAccount);
    window.addEventListener('focus', refreshAccount);
    window.addEventListener('pageshow', refreshAccount);
    document.addEventListener('visibilitychange', visible);
    return () => {
      alive.current = false;
      window.removeEventListener('moss-welcome', welcome);
      window.removeEventListener('moss-account-change', refreshAccount);
      window.removeEventListener('focus', refreshAccount);
      window.removeEventListener('pageshow', refreshAccount);
      document.removeEventListener('visibilitychange', visible);
    };
  }, []);

  useEffect(() => {
    if (!verifiedWelcome) return;
    track('quick_start_view');
    track('quick_start_rendered');
  }, [verifiedWelcome]);

  function savePending(next?: PendingGeneration) {
    const previous = pendingGeneration.current;
    if (editor && previous && !next) clearPoster();
    pendingGeneration.current = next;
    try {
      // A browser-bound cookie authorizes recovery. Never persist a guest token or prompt.
      const saved = next?.preview ? { preview: true, intentId: next.intentId, started: next.started } : next;
      if (next) sessionStorage.setItem(pendingGenerationKey, JSON.stringify(saved));
      else sessionStorage.removeItem(pendingGenerationKey);
      if (next?.preview && next.token) localStorage.setItem(previewKey, JSON.stringify(saved));
      else if (!next && previous?.preview && JSON.parse(localStorage.getItem(previewKey) || 'null')?.intentId === previous.intentId) localStorage.removeItem(previewKey);
    } catch { /* Keep in memory */ }
  }

  const visibleTags=useEffectEvent(()=>tags);
  useEffect(() => {
    const entry = offer ? 'empty' : guestOffer ? 'preview' : undefined;
    const target = document.querySelector(entry ? '[data-offer]' : editor ? '#studio .controls' : '#prompt');
    const key = entry || 'studio';
    if (!target || seen.current.has(key) || !('IntersectionObserver' in window)) return;
    let timer: number | undefined;
    let visible = false;
    const update = () => {
      clearTimeout(timer);
      if (visible && !document.hidden && !seen.current.has(key)) timer = window.setTimeout(() => {
        seen.current.add(key);
        if (entry) track('upgrade_impression', { entry,...visibleTags() });
        else track('studio_visible', { source: generationSource.current,...visibleTags() });
      },1000);
    };
    const observer = new IntersectionObserver(rows => {
      visible = rows[rows.length-1].intersectionRatio >= 0.5;
      update();
    }, { threshold: 0.5 });
    observer.observe(target);
    document.addEventListener('visibilitychange',update);
    return () => { observer.disconnect(); clearTimeout(timer); document.removeEventListener('visibilitychange',update); };
  },[offer,guestOffer]);

  function finish(result: GenerationBody, preview: boolean) {
    if (!pendingGeneration.current) return;
    const { intentId } = pendingGeneration.current;
    if (!alive.current) return;
    if (preview && recovering.current) track('preview_recovered');
    track('generate_success', { mode, size, source: generationSource.current,...snapshot.current?.tags });
    lastResult.current = lastSubmission.current;
    savePending();
    setIssue(undefined);
    setDelivery(preview || editor ? 'loading' : 'ready');
    setOutput({ image: result.image || '', intentId, submitted:snapshot.current });
    if (editor) {
      clearPoster();setNotice('');
      requestAnimationFrame(()=>document.getElementById('layout-result')?.scrollIntoView({block:'center'}));
    }
    setResultSeed(result.seed);
    setStatus(preview ? 'Loading your preview…' : 'Your image is ready.');
    if (preview) { markPreviewUsed(true); setPreviewComplete(true); }
    window.dispatchEvent(new Event('moss-account-change'));
  }

  function reportImage(event: 'image_loaded' | 'image_load_failed') {
    if (output && (signedIn === false || editor)) setDelivery(event === 'image_loaded' ? 'ready' : 'failed');
    if (!output) return;
    if (reportedImage.current===output.intentId) {
      if (editor && event==='image_loaded' && recoveredImage.current===output.intentId) {
        track('layout_reloaded',output.submitted?.tags);
        recoveredImage.current='';
      }
      return;
    }
    if (event==='image_load_failed') recoveredImage.current=output.intentId;
    reportedImage.current = output.intentId;
    track(event, { intentId: output.intentId,...output.submitted?.tags });
  }

  function showIssue(next: GenerationIssue) {
    setIssue(next);
    setError('');
    track('generation_error_view', { errorCode: next.code });
    if (next.kind === 'refunded' && next.code !== 'generation_safety_refunded') track('refunded_retry_cta_view', { errorCode: next.code });
  }

  async function fetchGenerationStatus(token: string) {
    for (let attempt = 0; attempt < statusRetryDelays.length; attempt++) {
      if (statusRetryDelays[attempt]) await new Promise(resolve => setTimeout(resolve, statusRetryDelays[attempt]));
      try {
        return await fetch(`/api/generate/status/?token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(15000) });
      } catch (error) {
        if (attempt === statusRetryDelays.length - 1) throw error;
      }
    }
    throw new Error('Generation status could not be checked.');
  }

  function waitForPoll(preview: boolean) {
    return new Promise<void>(resolve => {
      const wake = () => {
        if (document.hidden) return;
        if (preview) recovering.current = true;
        done();
      };
      function done() {
        clearTimeout(timer);
        document.removeEventListener('visibilitychange', wake);
        window.removeEventListener('pageshow', wake);
        resolve();
      }
      const timer = setTimeout(done, 3000);
      if (preview) {
        document.addEventListener('visibilitychange', wake);
        window.addEventListener('pageshow', wake);
      }
    });
  }

  async function pollUntilReady(token: string, preview: boolean, intentId: string) {
    let consecutivePollErrors = 0;
    for (let attempt = 0; attempt < 150; attempt++) {
      if (!alive.current || pendingGeneration.current?.intentId !== intentId) return;
      do {
        await waitForPoll(preview);
        if (!alive.current || pendingGeneration.current?.intentId !== intentId) return;
        if (preview && document.hidden) recovering.current = true;
      } while (preview && document.hidden);
      let poll: Response;
      try {
        poll = await fetchGenerationStatus(token);
      } catch {
        consecutivePollErrors++;
        if (consecutivePollErrors < 3) continue;
        throw new GenerationRequestError({ code: 'generation_poll_uncertain' }, 'This generation is still being checked. Avoid submitting it again immediately so you are not charged twice.');
      }
      const result = await poll.json() as GenerationBody;
      if (!alive.current || pendingGeneration.current?.intentId !== intentId) return;
      if (!poll.ok) {
        if (result.code === 'generation_poll_uncertain' && ++consecutivePollErrors < 3) continue;
        throw new GenerationRequestError(result, 'Could not check your generation.');
      }
      consecutivePollErrors = 0;
      if (result.status === 'COMPLETED') {
        if (preview && document.hidden) { recovering.current = true; continue; }
        finish(result, preview);
        return;
      }
      if (result.status === 'FAILED') {
        savePending();
        window.dispatchEvent(new Event('moss-account-change'));
        throw new GenerationRequestError(result, 'Generation failed.');
      }
      setStatus(result.status === 'IN_QUEUE' ? 'Your idea is in the queue…' : 'Bringing your idea to life…');
    }
    throw new GenerationRequestError({ code: 'generation_status_uncertain' }, 'This generation is still being checked. Avoid submitting it again immediately so you are not charged twice.');
  }

  async function generate(retryErrorCode?: ErrorCode) {
    if ((signedIn && remaining === null) || busy || pendingGeneration.current || accountError || signedIn === null || frozen || empty || !enabled) return;
    setError('');
    setIssue(undefined);
    if (model === 'base') {
      setError('MOSS-Image Base is available through the local workflows below. This hosted studio generates with SFT.');
      return;
    }
    const text = mode === 'text' ? prompt : layout;
    if (text.trim().length < 3) {
      setError('Add a few words about the image you have in mind.');
      return;
    }
    if (seed && (!/^\d+$/.test(seed) || Number(seed) > 2147483647)) {
      setError('Seed must be a whole number between 0 and 2147483647.');
      return;
    }
    try {
      if (editor?.invalid) throw new Error(editor.invalid);
      if (mode === 'layout') validateLayout(text, size);
    } catch (caught) {
      if (editor) track('layout_invalid',tags);
      setError((caught as Error).message);
      return;
    }

    if (editor && !challenge && !retryErrorCode) track('layout_render',{...tags,mode,size});
    if (signedIn === false && (mode === 'layout' || size !== 'square')) {
      if (editor) {
        signInRequested.current=true;track('layout_login',tags);
      }
      setError('Sign in to use JSON layout control and other canvas shapes.');
      window.dispatchEvent(new Event('moss-open-account'));
      return;
    }
    if (challenge && !proof) return;
    const submittedTags=tags && (retryErrorCode || output?.submitted?.poster)
      ? {...tags,edition:'revision' as const} : tags;
    if (editor) generationSource.current=tags?.edition==='sample'?'example':'manual';
    snapshot.current={text,poster:editor?.poster,tags:submittedTags,size,seed};
    if (editor) setNotice('');
    recovering.current = false;
    if (retryErrorCode) track('generation_retry', { errorCode: retryErrorCode });
    if (lastResult.current && lastResult.current !== signature) track('version_submit', { mode, size,...tags });
    lastSubmission.current = signature;
    if (!challenge) track('generate_submit', { mode, size, source: generationSource.current,...submittedTags });
    const intentId = crypto.randomUUID();
    const started = Date.now();
    const binding=editor && previousAccount.current ? {series:true,owner:previousAccount.current} : {};
    savePending({ intentId, preview: signedIn === false, started,...binding });
    if (editor?.poster && !saveDraft(intentId)) setNotice('Keep this tab open until the image is ready. Draft storage is unavailable.');
    setBusy(true);
    setStatus('Submitting your idea…');

    try {
      let response: Response;
      try {
        response = await fetch('/api/generate/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(editor && previousAccount.current ? {'X-Layout-Account':previousAccount.current} : {}), ...(challenge && proof ? { 'X-Starter-Check': proof } : {}) },
          body: JSON.stringify({
            intentId,
            ...(menuPoster ? { workflow: 'daily_specials' } : {}),
            prompt: text,
            size,
            mode,
            guidanceScale,
            steps,
            ...(seed ? { seed: Number(seed) } : {}),
          }),
          signal: AbortSignal.timeout(30000),
        });
      } catch {
        throw new GenerationRequestError({ code: 'generation_submit_uncertain' }, 'The request status could not be confirmed. Check this generation before submitting it again.');
      }

      const job = await response.json() as GenerationBody;
      if ((pendingGeneration.current as PendingGeneration | undefined)?.intentId !== intentId) return;
      if (job.code === 'starter_check' && job.sitekey && job.binding) {
        savePending();
        setProof('');
        setChallenge({ sitekey: job.sitekey, binding: job.binding, attempt: intentId });
        return;
      }
      setChallenge(undefined); setProof('');
      if (job.intentId || job.token) savePending({ intentId: job.intentId || intentId, token: job.token, preview: job.preview ?? !signedIn, started,...binding });
      if (!response.ok) {
        if (job.code !== 'generation_submit_uncertain' && job.code !== 'generation_poll_uncertain' && job.code !== 'generation_status_uncertain') savePending();
        throw new GenerationRequestError(job, 'Could not start generation.');
      }
      if (!job.preview) {
        setRemaining(job.remaining ?? null);
      }
      window.dispatchEvent(new Event('moss-account-change'));

      await pollUntilReady(job.token || '', Boolean(job.preview), intentId);
    } catch (caught) {
      const generationError = caught instanceof GenerationRequestError
        ? caught
        : new GenerationRequestError({}, caught instanceof Error ? caught.message : 'Something went wrong. Please try again later.');
      if (recovering.current) track('preview_recovery_failed');
      track('generate_fail', { mode, size, errorCode: generationError.code,...tags });

      if (generationError.code === 'invalid_job' && signedIn === false) {
        savePending();
        showIssue({ kind: 'generic', code: 'invalid_job', message: 'This preview has expired or is unavailable. Allow first-party cookies to access previews in this browser.' });
      } else if (generationError.code === 'preview_limit') {
        markPreviewUsed(true);
        setPreviewComplete(false);
      } else if (generationError.code === 'credits_exhausted' || generationError.code === 'starter_limit') {
        setRemaining(null);
        window.dispatchEvent(new Event('moss-account-change'));
      } else if (generationError.code === 'sign_in_required' || generationError.code === 'preview_requires_account') {
        window.dispatchEvent(new Event('moss-account-change'));
        window.dispatchEvent(new Event('moss-open-account'));
        setError(generationError.message);
      } else if (generationError.creditRestored || generationError.code === 'generation_failed_refunded') {
        savePending();
        if (signedIn === false) {
          markPreviewUsed(false);
          setPreviewComplete(false);
        }
        showIssue({ kind: 'refunded', code: generationError.code, message: generationError.message });
        window.dispatchEvent(new Event('moss-account-change'));
      } else if (generationError.code === 'generation_status_uncertain') {
        showIssue({ kind: 'uncertain', code: generationError.code, message: generationError.message });
      } else if (generationError.code === 'generation_submit_uncertain' || generationError.code === 'generation_poll_uncertain') {
        showIssue({ kind: 'uncertain', code: generationError.code, message: generationError.message });
      } else {
        if (pendingGeneration.current) {
          showIssue({ kind: 'uncertain', code: generationError.code, message: 'Check the original request before submitting again.' });
        } else showIssue({ kind: 'generic', code: generationError.code, message: generationError.message });
      }
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  const resumePreview = useEffectEvent(() => {
    if (!document.hidden && pendingGeneration.current?.preview && signedIn !== null && !busy) {
      void checkPendingStatus(true);
    }
  });

  useEffect(() => {
    const resume = () => resumePreview();
    resume();
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', resume);
    return () => {
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', resume);
    };
  }, [signedIn]);

  async function checkPendingStatus(automatic = false) {
    const pending = pendingGeneration.current;
    if (!pending || busy || checking.current) return;
    checking.current = true;
    recovering.current = !!pending.preview;
    if (!automatic) track('uncertain_recheck_click', { errorCode: issue?.code || 'generation_status_uncertain' });
    setBusy(true);
    setStatus('Checking the original generation…');
    try {
      let token = pending.token;
      if (!token) {
        const intentResponse = await fetch(`/api/generate/intent/?id=${encodeURIComponent(pending.intentId)}`, { signal: AbortSignal.timeout(15000) });
        const intent = await intentResponse.json() as { token?: string; outcome?: string; error?: string };
        if (!alive.current || pendingGeneration.current?.intentId !== pending.intentId) return;
        if (intentResponse.status === 404) {
          if (pending.preview) track('preview_recovery_failed');
          savePending();
          setIssue({ kind: 'generic', code: 'generation_unavailable', message: 'This request is unavailable in this browser or has expired.' });
          return;
        }
        if (!intentResponse.ok) throw new Error(intent.error || 'This generation could not be checked.');
        token = intent.token;
        if (!token) {
          setIssue({ kind: 'uncertain', code: 'generation_submit_uncertain', message: 'The provider has not returned a job ID yet. Do not submit this prompt again yet.' });
          return;
        }
        savePending({ ...pending, token });
      }
      const response = await fetchGenerationStatus(token);
      const result = await response.json() as GenerationBody;
      if (!alive.current || pendingGeneration.current?.intentId !== pending.intentId) return;
      if (!response.ok) throw new GenerationRequestError(result, 'Could not check your generation.');
      if (result.status === 'COMPLETED') {
        finish(result, pending.preview ?? !signedIn);
        return;
      }
      if (result.status === 'FAILED') {
        savePending();
        throw new GenerationRequestError(result, 'Generation failed.');
      }
      if (pending.preview) {
        await pollUntilReady(token, true, pending.intentId);
        return;
      }
      setIssue({ kind: 'uncertain', code: 'generation_status_uncertain', message: 'The original generation is still running. Check it again shortly.' });
    } catch (caught) {
      const generationError = caught instanceof GenerationRequestError ? caught : new GenerationRequestError({}, caught instanceof Error ? caught.message : 'This generation could not be checked.');
      if (!alive.current) return;
      if (pending.preview) track('preview_recovery_failed');
      if (pending.preview && generationError.code === 'invalid_job') {
        savePending();
        setIssue({ kind: 'generic', code: 'invalid_job', message: 'This preview has expired or is unavailable in this browser.' });
      } else if (generationError.creditRestored) {
        if (signedIn === false) { markPreviewUsed(false); setPreviewComplete(false); }
        window.dispatchEvent(new Event('moss-account-change'));
        savePending();
        showIssue({ kind: 'refunded', code: generationError.code, message: generationError.message });
      } else {
        setIssue({ kind: 'uncertain', code: generationError.code, message: generationError.message });
      }
    } finally {
      checking.current = false;
      if (alive.current) setBusy(false);
    }
  }

  async function download() {
    track('download_click',output?.submitted?.tags);
    setDownloading(true);
    try {
      setError('');
      const response = await fetch(image);
      if (!response.ok || (image.startsWith('/api/generate/preview/') && !response.headers.get('content-type')?.startsWith('image/png'))) throw new Error();
      const url = URL.createObjectURL(await response.blob());
      track('download_fetched',output?.submitted?.tags);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `moss-image-${resultSeed ?? Date.now()}.png`;
      anchor.click();
      track('download_started',output?.submitted?.tags);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      track('download_failed',output?.submitted?.tags);
      setError('Download could not complete. Use “Open image” to save from a new tab.');
    } finally {
      setDownloading(false);
    }
  }

  async function copyCurrentPrompt() {
    await navigator.clipboard.writeText(output?.submitted?.text ?? (mode === 'text' ? prompt : layout));
  }

  function tryAnotherPrompt() {
    if (!pending) setIssue(undefined);
    setError('');
    if (editor) {editor.edit();return;}
    document.getElementById('prompt')?.focus();
    document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' });
  }

  function dismissWelcome() {
    setVerifiedWelcome(false);
    const url = new URL(window.location.href);
    url.searchParams.delete('verified');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  }

  function applyExample(id: string, source: 'example' | 'quick_start' = 'example') {
    setMenuPoster(false);
    const selected = featuredImageById(id);
    if (!selected) return;
    setMode(selected.mode);
    setSize(selected.size);
    setSeed(String(selected.seed));
    setError('');
    if (!pending) setIssue(undefined);
    generationSource.current = source;
    if (selected.mode === 'layout') setLayout(selected.prompt);
    else setPrompt(selected.prompt);
    document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' });
  }

  function changeCanvasShape() {
    if (editor) {editor.edit();return;}
    const order: Array<keyof typeof sizes> = ['square', 'portrait', 'landscape'];
    setSize(order[(order.indexOf(size) + 1) % order.length]);
    setIssue(undefined);
  }

  return <>
    {!editor && verifiedWelcome && <><div className="verified-welcome" role="status"><div><strong>Your 3 starter credits are ready.</strong><span>Choose a tested starting point, then make it yours.</span></div><Link href="/gallery/">Browse examples</Link><button type="button" onClick={dismissWelcome}>Dismiss</button></div><section className="verified-quick-starts" aria-label="Quick start prompts"><span className="eyebrow">QUICK START</span><div>{quickStarts.map(example => <button type="button" key={example.id} onClick={() => { track('quick_start_select', { example: example.id }); applyExample(example.id, 'quick_start'); setVerifiedWelcome(false); }}><span><Image src={example.src} alt="" fill sizes="120px"/></span><strong>{example.title}</strong><small>{example.mode === 'layout' ? 'JSON layout' : 'Text prompt'}</small></button>)}</div></section></>}
    <section id="studio" className="studio">
      <div className="controls">
        {editor ? <div className="render-intro">
          <strong>MOSS-Image SFT · 1 credit per render</strong>
          <p>Each render redraws the artwork. Check the lettering and placement before sharing.</p>
          {notice && <p role="status">{notice}</p>}
          {editor.poster && signedIn && empty && offer && <small>Checkout keeps this draft in this tab for up to 15 minutes. Copy the JSON for longer storage.</small>}
          {signedIn && <Link href="/account/#images">View saved images and prompts →</Link>}
        </div> : <>
        <div className="panel-title"><span><Sparkles size={17}/> Your imagination, a little wilder.</span><span className="tiny-tag">MOSS-Image {model === 'sft' ? 'SFT' : 'Base'}</span></div>
        {menuPoster && <div className="base-model-notice" role="status"><strong>Your daily specials are ready to generate.</strong><p>Review the imported wording below, then generate your poster. Check every dish and price in the finished image before sharing.</p><a href={menuReturnHref}>Return to PrintableMenu →</a></div>}
        <fieldset className="model-selector">
          <legend>Model</legend>
          <button type="button" className={model === 'sft' ? 'selected' : ''} aria-pressed={model === 'sft'} onClick={() => { setModel('sft'); setError(''); }}><span><strong>MOSS-Image SFT</strong><small>Hosted here · stronger text-led generation</small></span>{model === 'sft' && <Check size={14}/>}</button>
          <button type="button" className={model === 'base' ? 'selected' : ''} aria-pressed={model === 'base'} onClick={() => { setModel('base'); setError(''); }}><span><strong>MOSS-Image Base</strong><small>Foundation checkpoint · local setup</small></span>{model === 'base' && <Check size={14}/>}</button>
        </fieldset>
        {model === 'base' && <div className="base-model-notice"><strong>Base runs locally.</strong><p>The hosted endpoint connected to this studio serves MOSS-Image SFT. Use the official Base weights with a matching ComfyUI workflow.</p><div><Link href="/guide/local-deploy/">Local install guide</Link><Link href="/workflows/">Download workflows</Link></div></div>}
        <div className="tabs" aria-label="Prompt mode">
          <button type="button" aria-pressed={mode === 'text'} className={mode === 'text' ? 'active' : ''} onClick={() => setMode('text')}>Text to image</button>
          <button type="button" aria-pressed={mode === 'layout'} className={mode === 'layout' ? 'active' : ''} title={signedIn === false ? 'Sign in to use JSON layout control' : undefined} onClick={() => setMode('layout')}><span className="code-icon">{'{ }'}</span> JSON layout <span className="tab-detail">Advanced</span></button>
        </div>
        <label className="field-label" htmlFor="prompt">{mode === 'text' ? 'Describe your image' : 'Define your layout'}<span>Make it yours.</span></label>
        <div className="prompt-wrap"><textarea id="prompt" maxLength={4000} className={mode === 'layout' ? 'json-input' : ''} placeholder="A quiet little cabin, tucked into a moss-covered forest. Morning light, a little mist, a world of possibility…" value={mode === 'text' ? prompt : layout} onChange={event => { generationSource.current = 'manual'; if (mode === 'text') setPrompt(event.target.value); else setLayout(event.target.value); }}/><span className="char-count">{(mode === 'text' ? prompt : layout).length} / 4000</span></div>
        <div className="prompt-ideas"><span>Try an idea</span>{examples.map(example => <button type="button" key={example.id} onClick={() => applyExample(example.id)}>{example.title}</button>)}</div>
        </>}
        <fieldset className="size-options"><legend>Aspect ratio</legend>{Object.entries(sizes).map(([key, value]) => <button type="button" key={key} className={size === key ? 'selected' : ''} aria-pressed={size === key} disabled={editor ? busy || pending || buying : signedIn === false && key !== 'square'} title={!editor && signedIn === false && key !== 'square' ? 'Sign in to unlock every canvas shape' : undefined} onClick={() => {
          if (editor) {
            try {validateLayout(editor.output,key as keyof typeof sizes);}
            catch {track('layout_invalid',tags);setError('The boxes don’t fit this canvas. Adjust the coordinates or keep your current size.');return;}
            setError('');
          }
          setSize(key as keyof typeof sizes);
        }}><span className={`ratio-icon ${key}`}/><span>{value.label}<small>{value.ratio}</small></span>{size === key && <Check size={13}/>}</button>)}</fieldset>
        <button type="button" className="advanced" onClick={() => setAdvanced(!advanced)} aria-expanded={advanced}><SlidersHorizontal size={15}/> Advanced settings <span>{advanced ? '−' : '+'}</span></button>
        {advanced && <div className="advanced-content"><label htmlFor="seed">Seed <small>Leave blank for a new variation.</small></label><input id="seed" disabled={!!editor && (busy || pending || buying)} inputMode="numeric" placeholder="Random" value={seed} onChange={event => setSeed(event.target.value)}/><p>1 image · {steps} steps · CFG {guidanceScale} · {signedIn === false ? '1024 × 1024 px free preview' : `${sizes[size].width} × ${sizes[size].height} px`}</p>{localOnlyPreset && <p className="preset-boundary"><strong>Hosted settings applied where supported.</strong> Shift and SLG belong to local ComfyUI workflows and are not sent to the hosted API.</p>}</div>}
        {challenge && <StarterCheck key={challenge.attempt} {...challenge} onToken={setProof}/>}
        {accountError ? <button className="generate" onClick={() => window.dispatchEvent(new Event('moss-account-change'))}>Retry balance check</button>
          : pending ? <button className="generate" disabled={busy} onClick={() => void checkPendingStatus()}>Check status</button>
          : frozen ? <p>Account paused. <Link href="/contact/">Contact support</Link></p>
          : waitingForPreview && editor ? <button className="generate" disabled={delivery==='loading'} onClick={()=>{setDelivery('loading');setReload(n=>n+1);}}>{delivery==='loading'?'Loading artwork…':'Reload original image'}</button>
          : editor && empty && !busy && (buying || issue || error || image) ? <p role="status">{buying?'Opening checkout…':image ? 'Your image is saved. Download it or prepare your next design.' : 'Check your balance before continuing.'} <Link href="/account/">Check account</Link></p>
          : empty && !busy && model === 'sft' ? offer ? <div className="upgrade-card" id="studio-action" data-offer="">
            {editor?.poster && <p>Keep this layout for your {editor.previous?'next ':''}poster. One payment, no subscription. Credits never expire.</p>}
            <button type="button" className="generate" disabled={!!editor?.invalid} onClick={() => {
              if (editor?.poster) {
                if (!saveDraft() && !window.confirm('This tab can’t save your draft. Cancel and copy the JSON first, or continue without a saved draft.')) return;
                setBuying(true);
              }
              selectPlan('pack','empty',tags);
            }}>Get {pack.amount.replace('images','credits')} · {pack.priceLabel} once</button>
            <Link href="/pricing/" onClick={e=>{if (editor?.poster && !saveDraft() && !window.confirm('This tab can’t save your draft. Cancel and copy JSON first, or continue without a saved draft.')) {e.preventDefault();return;}track('upgrade_pricing_click',{entry:'empty',...tags});}}>View plans</Link>
            {editor && <button onClick={editor.edit}>Return to editing</button>}
          </div> : <p role="status">{reserved ? 'A previous generation is under review.' : confirming ? 'Waiting for payment confirmation. Please do not pay twice.' : 'Purchases are paused.'} <Link href="/account/">Check account</Link></p>
          : waitingForPreview ? <button type="button" className="generate" disabled={delivery === 'loading'} onClick={() => {
              setError(''); setDelivery('loading'); setReload(n => n + 1);
            }}>{delivery === 'loading' ? 'Loading preview…' : 'Reload original image'}</button>
          : !editor && previewExhausted && signedIn === false ? <div className="preview-signup-cta"><strong>Ready for more?</strong><span>Sign in by email for 3 starter images. No credit card required.</span><div><button type="button" onClick={() => window.dispatchEvent(new Event('moss-open-account'))}>Sign in free</button><Link href="/pricing/">See pricing</Link></div></div> : <button type="button" className="generate" disabled={!!editor?.invalid || !!challenge && !proof || signedIn === null || (signedIn && remaining === null) || model === 'base' || busy || enabled !== true || (mode === 'text' ? prompt : layout).trim().length < 3} onClick={() => void generate()}>{busy ? <LoaderCircle className="spin" size={18}/> : <Sparkles size={18}/>} {model === 'base' ? 'Base requires local setup' : busy ? 'Creating your image…' : (mode === 'text' ? prompt : layout).trim().length < 3 ? 'Enter a prompt to generate' : signedIn === false && (mode === 'layout' || size !== 'square') ? 'Sign in to generate' : editor ? 'Generate image · 1 credit' : signedIn === false && prompt === examples[0]?.prompt ? 'Generate bilingual menu preview' : signedIn === false ? 'Generate free preview' : 'Generate image'}</button>}
        {busy && pendingGeneration.current?.preview && pendingGeneration.current.started && <p className="quota"><WaitTime started={pendingGeneration.current.started}/></p>}
        <div className="quota" role="status">{accountError ? 'Balance unavailable.' : model === 'base' ? 'Base is not sent to the hosted SFT endpoint.' : enabled === null ? 'Checking studio availability…' : enabled ? (editor && signedIn === false ? 'Free to edit and copy. Sign in to render. Eligible new accounts get 3 starter credits.' : signedIn === false ? (waitingForPreview ? 'Reloading the original does not use another preview.' : previewExhausted ? 'Free preview used · Sign in for 3 starter images' : '1 free 1024 × 1024 text preview · No sign-in required') : remaining === null ? 'Checking your image credits…' : remaining === 1 ? '1 credit left' : `${remaining} credits available`) : 'New generations are temporarily paused while the official provider connection is verified. Existing images remain available in your account.'}</div>
        {error && <p role="alert" className="error">{error}</p>}
      </div>
      <div className="preview-panel" id={editor?'layout-result':undefined} hidden={!!editor && !image && !busy && !issue}>
        <div className="preview-top"><span><span className={`status-dot ${busy ? 'pulsing' : ''}`}/>{busy ? 'CREATING' : 'YOUR CANVAS'}</span><span>{editor ? 'SFT · REVIEW BEFORE SHARING' : signedIn === false ? '1024 × 1024 PREVIEW' : `${sizes[size].width} × ${sizes[size].height}`}</span></div>
        <div className="canvas" aria-live="polite">
          {image ? <img key={output?.intentId + '-' + reload} src={image} alt="Your MOSS-Image generation"
            onLoad={() => reportImage('image_loaded')} onError={() => reportImage('image_load_failed')}/> : editor ? <span>Check your layout before generating.</span> : <div className="empty-canvas example-canvas"><Image className="empty-preview-image" src={examples[0].src} alt="Example MOSS-Image output" fill sizes="(max-width: 760px) 100vw, 50vw" priority/><div className="empty-example-card"><span className="canvas-note">{menuPoster ? 'EXAMPLE OUTPUT · YOUR POSTER WILL APPEAR HERE' : 'REAL EXAMPLE OUTPUT'}</span><h2>{menuPoster ? <>Your specials,<br/><em>ready to share.</em></> : <>Start with a prompt<br/><em>that already works.</em></>}</h2><p>{menuPoster ? 'Your PrintableMenu dishes are loaded. Review the prompt and choose Generate to create your poster.' : prompt === examples[0].prompt ? 'This bilingual menu prompt is already filled in below. Edit it or generate the preview.' : 'Load this bilingual menu example, then make it your own.'}</p>{!menuPoster && <button type="button" onClick={() => applyExample(examples[0].id)}>{prompt === examples[0].prompt ? 'Loaded in prompt' : 'Use this example'}</button>}</div></div>}
          {busy && <div className="loading-overlay"><LoaderCircle className="spin"/><p>{status}</p></div>}
        </div>
        {waitingForPreview && delivery === 'failed' && <p role="alert">{editor?'Your image could not load. Retry the original or open your account.':'Your preview could not load. Reload it in this browser within one hour of generation.'}</p>}
        {image && signedIn && remaining !== null && <div className="quota">{remaining} {remaining === 1 ? 'credit' : 'credits'} available{offer && <> · <a href="#studio-action">Get more credits</a></>}</div>}
        <div className="preview-bottom"><span>{image ? `Seed ${resultSeed ?? 'random'}` : editor ? '' : 'Use the example or write your own prompt.'}</span>{image ? <div className="result-actions"><a href={image} onClick={()=>track('open_image',output?.submitted?.tags)} target="_blank"  rel="noreferrer">Open image</a><button onClick={download} disabled={downloading}><ArrowDownToLine size={15}/> Download</button><button disabled={!!editor && !output?.submitted} onClick={() => void copyCurrentPrompt()}>Copy prompt</button></div> : <span className="preview-mark">✳</span>}</div>
        {image && menuPoster && <p className="concept-note">Check all dishes and prices before sharing. <a href={menuReturnHref}>Edit your menu or make a printable PDF in PrintableMenu →</a></p>}
        {editor && image && delivery==='ready' && !busy && !pending && output?.submitted && <div className="series-followup">
          <button onClick={tryAnotherPrompt}>Make another version</button>
          {output.submitted.poster && <button className="generate" onClick={()=>{
            const shot=output.submitted!;
            track('layout_next',shot.tags);
            editor.next(shot.poster!,core(shot.poster!));
            setSeed(shot.seed);setSize(shot.size);
            setError('');setIssue(undefined);setNotice('Your previous image is saved in My images.');
            setOutput(undefined);
          }}>Use this layout for the next show</button>}
        </div>}
        {!editor && image && !waitingForPreview && <div className="result-next"><span>What&apos;s next?</span><div><button type="button" onClick={tryAnotherPrompt}><RotateCcw size={15}/><strong>Make another version</strong><small>Return to your wording and refine it.</small></button><Link href="/json-layout/"><span className="code-icon">{'{ }'}</span><strong>Build a JSON layout</strong><small>Guide text and objects into regions.</small></Link><Link href="/account/#images"><span>▧</span><strong>Browse your images</strong><small>Return to saved work and prompts.</small></Link></div></div>}
        {previewComplete && !waitingForPreview && signedIn === false && <div className="preview-complete" role="status"><div><strong>Free preview complete.</strong><span>Download your preview within one hour. New accounts get 3 starter images and private generation history.</span></div><button type="button" onClick={() => window.dispatchEvent(new Event('moss-open-account'))}>Sign in free</button></div>}
        {editor && issue?.code==='daily_budget_exhausted' ? <p role="alert">The shared free budget is used up. Try again tomorrow.</p> : safetyBlocked ? <div className="generation-notice refunded" role="alert">
          <strong>This request was blocked by the safety checker.</strong>
          <p>{signedIn === false ? 'This preview did not count toward your daily limit.' : 'Your image credit has been restored.'} Please revise your prompt before generating again.</p>
          <div><button type="button" onClick={tryAnotherPrompt}>{editor?'Edit layout':'Edit prompt'}</button></div>
        </div> : issue && <div className={`generation-notice ${issue.kind}`} role="alert">
          <strong>{issue.kind === 'refunded' ? 'This generation didn’t complete.' : issue.kind === 'uncertain' ? 'This generation is still being checked.' : 'Generation could not continue.'}</strong>
          <p>{issue.kind === 'refunded' ? (signedIn === false ? 'This preview did not count toward your daily limit. Adjust the prompt and try again.' : 'Your credit has been restored. Adjust your prompt or canvas shape and try again.') : issue.message}</p>
          {issue.kind === 'refunded' && <div><button type="button" onClick={() => void generate(issue.code)}>Try again</button><button type="button" className="secondary" onClick={changeCanvasShape}>{editor?'Edit layout':'Change canvas shape'}</button></div>}
          {issue.kind === 'uncertain' && <button type="button" className="secondary" onClick={() => void checkPendingStatus()} disabled={busy}>Check status</button>}
        </div>}
        {guestOffer && <div className="upgrade-card" data-offer="">
          <p>Need more images? One payment, no subscription.</p>
          <div><button type="button" onClick={() => selectPlan('pack','preview')}>Buy 30 credits · $9.99 once</button>
            <Link href="/pricing/" onClick={() => track('upgrade_pricing_click',{entry:'preview'})}>View plans</Link></div>
        </div>}
      </div>
    </section>
    {!editor && <><p className="studio-early-access">Want to work from an existing image? <Link href="/image-editing-early-access/">Join image-editing early access</Link>.</p>
    <section className="inspiration" id="inspiration">
      <div className="section-heading"><div><span className="eyebrow">MADE IN THIS STUDIO</span><h2>What you can build.</h2></div><Link href="/gallery/" className="text-link">View all 31 creations</Link></div>
      <div className="inspiration-grid">{examples.map(example => <button type="button" key={example.id} className="inspiration-card" onClick={() => applyExample(example.id)}><div className="art featured-art"><Image src={example.src} alt={example.alt} fill sizes="(max-width: 760px) 100vw, 33vw"/><span className="art-label">MOSS-IMAGE SFT OUTPUT</span><span className="use-prompt">Try this prompt</span></div><div className="card-caption"><span>{example.title}<small>{example.label === 'BILINGUAL TEXT' ? 'Chinese + English text' : example.label === 'JSON LAYOUT' ? 'JSON layout control' : 'Visual quality'}</small></span></div></button>)}</div>
      <p className="concept-note">Generated with MOSS-Image SFT in this studio. Select a card to try its prompt.</p>
    </section></>}
  </>;
}
