import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions, Response as MFResponse } from 'miniflare';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('PrintableMenu arrival → generation outcome → signed paid Stripe webhook (mocked network)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-referral-'));
  const secret = 'referral-test-secret-32-characters-long';
  const webhookSecret = 'whsec_referral_test';
  const sign = (value: string, purpose: string) => createHmac('sha256', secret).update(`${purpose}:${value}`).digest('hex');
  let idempotencyKey: string | null = null;
  let checkoutForm: URLSearchParams | undefined;
  let generationNumber = 0;
  await build({ entryPoints: ['tests/worker-fixture.ts'], outfile: join(dir, 'worker.mjs'), bundle: true, format: 'esm', platform: 'node', target: 'es2022', external: ['cloudflare:workers', 'node:*'] });
  const options = convertV4MiniflareOptions({
    modules: true, script: await readFile(join(dir, 'worker.mjs'), 'utf8'), compatibilityDate: '2026-10-21', compatibilityFlags: ['nodejs_compat'],
    durableObjects: { GENERATION_STATE: { className: 'TestState', useSQLite: true } },
    bindings: { APP_SECRET: secret, APP_ORIGIN: 'https://mossimage.run', GENERATION_ENABLED: 'true', ACCEPT_NEW_GENERATIONS: 'true', ACCEPT_NEW_CHECKOUTS: 'true', GENERATION_PROVIDER: 'fal', FAL_KEY: 'mock', DAILY_PIXEL_LIMIT: '20000000', AUTH_ENABLED: 'true', STRIPE_SECRET_KEY: 'mock', STRIPE_WEBHOOK_SECRET: webhookSecret, STRIPE_PRICE_CREDIT_PACK_30: 'price_test', STRIPE_PRICE_PRO_MONTHLY_80: 'price_monthly', STRIPE_PRICE_PRO_ANNUAL_800: 'price_annual', ADMIN_EMAIL: 'owner@example.com' },
    outboundService: async request => {
      const url = new URL(request.url);
      if (url.origin === 'https://api.stripe.com' && url.pathname === '/v1/checkout/sessions') {
        idempotencyKey = request.headers.get('idempotency-key');
        checkoutForm = new URLSearchParams(await request.text());
        return MFResponse.json({ id: 'cs_test_referral', url: 'https://checkout.stripe.com/test' });
      }
      if (url.origin === 'https://queue.fal.run' && request.method === 'POST') return MFResponse.json({ request_id: `referral-${++generationNumber}` });
      throw new Error('Unapproved mock network request');
    },
  });
  options.resourcePersistencePath = join(dir, 'state');
  const mf = new Miniflare(options);
  try {
    const namespace = await mf.getDurableObjectNamespace('GENERATION_STATE');
    const stub = namespace.get(namespace.idFromName('generation-ledger-v1'));
    const state = async (path: string, body: unknown) => {
      const r = await stub.fetch('https://state.internal' + path, { method: 'POST', body: JSON.stringify(body) });
      assert.equal(r.status, 200); return r.json() as Promise<any>;
    };
    const start = Date.now() - 1000;
    const arrival = await mf.dispatchFetch('https://mossimage.run/?utm_source=printablemenu');
    assert.equal(arrival.status, 200);
    const referralCookie = arrival.headers.get('set-cookie')!.split(';')[0];
    assert.match(arrival.headers.get('set-cookie')!, /HttpOnly/);
    const again = await mf.dispatchFetch('https://mossimage.run/?utm_source=printablemenu', { headers: { cookie: referralCookie } });
    assert.equal(again.headers.get('set-cookie')!.split(';')[0], referralCookie);
    const referralId = referralCookie.split('=')[1].split('.')[0];
    const referral = { visitorHash: sign(referralId, 'printablemenu-visitor') };
    const email = 'owner@example.com', userId = sign(email, 'user'), token = 'session-for-referral-test';
    await state('/auth/request', { email, codeHash: 'c'.repeat(64), owner: 'd'.repeat(64) });
    await state('/auth/verify', { email, codeHash: 'c'.repeat(64), userId, sessionHash: sign(token, 'session') });
    const cookie = `${referralCookie}; moss_session=${token}`;
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      await state('/test-clock', Date.now() + i * 31000);
      const intentId = crypto.randomUUID(); ids.push(intentId);
      const r = await mf.dispatchFetch('https://mossimage.run/api/generate/', { method: 'POST', headers: { origin: 'https://mossimage.run', 'content-type': 'application/json', cookie, 'cf-connecting-ip': '203.0.113.12' }, body: JSON.stringify({ intentId, prompt: 'Today specials Latte $5.50', mode: 'text', size: 'square', workflow: 'daily_specials' }) });
      assert.equal(r.status, 202, await r.clone().text());
    }
    await state('/intent/resolve', { intentId: ids[0], outcome: 'completed', creditAction: 'consumed' });
    await state('/intent/resolve', { intentId: ids[1], outcome: 'official_api_failed_refunded', creditAction: 'restored' });
    const purchaseId=crypto.randomUUID();
    const checkout = await mf.dispatchFetch('https://mossimage.run/api/billing/checkout/', { method: 'POST', headers: { origin: 'https://mossimage.run', 'content-type': 'application/json', cookie }, body: JSON.stringify({ plan: 'pack', entry:'pricing', accountId:userId, attempt:purchaseId }) });
    assert.equal(checkout.status, 200);
    assert.equal(idempotencyKey,`moss-${userId}-${purchaseId}`);
    assert.equal(checkoutForm?.get('metadata[entry]'),'pricing');
    assert.equal(checkoutForm?.get('metadata[referral_source]'), 'printablemenu');
    assert.equal(checkoutForm?.get('metadata[referral_visitor]'), referral.visitorHash);
    const nextShow = await mf.dispatchFetch('https://mossimage.run/api/billing/checkout/', {
      method:'POST', headers:{origin:'https://mossimage.run',cookie:'moss_session='+token},
      body:JSON.stringify({plan:'pack',entry:'empty',series:'next_show',accountId:userId,attempt:crypto.randomUUID()})
    });
    assert.equal(nextShow.status,200);
    assert.equal(checkoutForm?.get('metadata[series]'),'next_show');
    assert.equal(checkoutForm?.get('metadata[entry]'),'empty');
    const old = `${referralId}.${Date.now() - 8 * 86400000}`;
    for (const invalid of [referralCookie + 'tampered', `moss_printablemenu=${old}.${sign(old, 'printablemenu-referral')}`]) {
      const r = await mf.dispatchFetch('https://mossimage.run/api/billing/checkout/', { method: 'POST', headers: { origin: 'https://mossimage.run', 'content-type': 'application/json', cookie: `${invalid}; moss_session=${token}` }, body: JSON.stringify({ plan: 'pack' }) });
      assert.equal(r.status, 200);
      assert.equal(checkoutForm?.has('metadata[referral_visitor]'), false);
    }
    const eventTime = Math.floor(Date.now() / 1000);
    const paid = { id: 'evt_referral_paid', created: eventTime, type: 'checkout.session.completed', data: { object: { id: 'cs_test_referral', payment_status: 'paid', payment_intent: 'pi_referral', amount_total: 999, currency: 'usd', metadata: { user_id: userId, plan: 'pack', referral_source: 'printablemenu', referral_visitor: referral.visitorHash } } } };
    const webhook = async (event: unknown, valid = true) => {
      const body = JSON.stringify(event), timestamp = Math.floor(Date.now() / 1000);
      const signature = createHmac('sha256', valid ? webhookSecret : 'wrong').update(`${timestamp}.${body}`).digest('hex');
      return mf.dispatchFetch('https://mossimage.run/api/stripe/webhook/', { method: 'POST', headers: { 'stripe-signature': `t=${timestamp},v1=${signature}` }, body });
    };
    assert.equal((await webhook(paid, false)).status, 400);
    const unpaid = { ...paid, id: 'evt_referral_unpaid', data: { object: { ...paid.data.object, payment_status: 'unpaid' } } };
    assert.equal((await webhook(unpaid)).status, 200);
    assert.equal((await state('/account/dashboard', {userId})).account.packCredits,0);
    for (let i = 0; i < 2; i++) assert.equal((await webhook(paid)).status, 200);
    assert.equal((await webhook({ ...paid, id: 'evt_referral_delayed', type: 'checkout.session.async_payment_succeeded' })).status, 200);
    const refund = { id: 'evt_referral_refund', created: eventTime, type: 'charge.refunded', data: { object: { payment_intent: 'pi_referral', amount: 999, amount_refunded: 200 } } };
    for (let i = 0; i < 2; i++) assert.equal((await webhook(refund)).status, 200);
    await state('/reserve', { owner: 'e'.repeat(64), pixels: 262144, referralVisitor: referral.visitorHash });
    await state('/test-clock', Date.now() + 90000);
    const summary = await state('/analytics/summary', { days: 7, referralFrom: start });
    const row = summary.printableMenu;
    assert.deepEqual([row.arrivals, row.visitors, row.submissions, row.accepted, row.completed, row.failed, row.unresolved, row.checkoutOpens], [2, 1, 3, 3, 1, 1, 1, 1]);
    assert.deepEqual(row.payments, [{ currency: 'usd', orders: 1, gross: 999, refunded: 200, net: 799 }]);
    assert.equal((await state('/account/dashboard', { userId })).account.packCredits, 30);
    assert.equal(JSON.stringify(summary).includes(referral.visitorHash), false);
    assert.deepEqual(summary.commerce.receipts,[{entry:'unknown',plan:'pack',paid:1,granted:1,refunded:0}]);
    const full={...refund,id:'evt_full',data:{object:{...refund.data.object,amount_refunded:999}}};
    assert.equal((await webhook(full)).status,200);
    assert.equal((await webhook({...full,id:'evt_repeat_full'})).status,200);
    assert.equal((await state('/account/dashboard',{userId})).account.frozen,false);
    for (const [plan,credits] of [['monthly',80],['annual',800]] as const) {
      const attempt=crypto.randomUUID();
      const session={id:'cs_'+plan,invoice:'in_'+plan,subscription:'sub_'+plan,metadata:{plan,user_id:userId,checkout_attempt:attempt},payment_status:'paid'};
      const end=eventTime+(plan==='monthly'?28:365)*86400;
      const invoice={id:'evt_paid_'+plan,type:'invoice.paid',data:{object:{
        id:session.invoice,billing_reason:'subscription_create',
        parent:{subscription_details:{subscription:session.subscription,metadata:session.metadata}},
        lines:{data:[{proration:true},{pricing:{price_details:{price:'price_'+plan}},period:{start:eventTime,end}}]},
      }}};
      if(plan==='annual') assert.equal((await webhook(invoice)).status,200);
      for (const id of ['one','two']) assert.equal((await webhook({id:'evt_'+plan+id,created:eventTime,type:'checkout.session.async_payment_succeeded',data:{object:session}})).status,200);
      if(plan==='monthly') assert.equal((await state('/account/dashboard',{userId})).account.subscriptionCredits,0);
      assert.equal((await webhook(invoice)).status,200);
      const account=(await state('/session',{sessionHash:sign(token,'session'),includeBalanceStatus:true,attempt})).account;
      assert.equal(account.subscriptionExpires,end*1000);
      assert.equal(account.subscriptionCredits,credits);
      assert.equal(account.checkoutGranted,true);
    }
    const after=await state('/analytics/summary',{days:7});
    assert.equal(after.commerce.buyers,1);
    assert.equal(after.commerce.receipts.length,3);
    const seriesOrder={id:'cs_series',payment_intent:'pi_series',payment_status:'paid',amount_total:999,currency:'usd',
      metadata:{plan:'pack',user_id:userId,entry:'empty',series:'next_show'}};
    for(const type of ['checkout.session.async_payment_succeeded','checkout.session.completed']){
      assert.equal((await webhook({id:'evt_series_'+type,type,created:eventTime,data:{object:seriesOrder}})).status,200);
    }
    const byEntry=(await state('/analytics/summary',{days:7})).commerce.receipts;
    assert.deepEqual(byEntry.find((r:{entry:string})=>r.entry==='empty_next_show'),{entry:'empty_next_show',plan:'pack',paid:1,granted:1,refunded:0});
    await state('/billing/receipt',{paymentId:'pi_wait',sessionId:'cs_wait',userId,plan:'pack',paidAt:eventTime*1000});
    assert.equal((await state('/session',{sessionHash:sign(token,'session'),includeBalanceStatus:true})).account.paymentPending,true);
    const blocked=await mf.dispatchFetch('https://mossimage.run/api/billing/checkout/',{method:'POST',headers:{origin:'https://mossimage.run',cookie},body:JSON.stringify({plan:'pack'})});
    assert.equal(blocked.status,409);
    await state('/billing/event',{eventId:'evt_wait',action:'pack',paymentId:'pi_wait',userId});
    assert.equal((await state('/session',{sessionHash:sign(token,'session'),includeBalanceStatus:true})).account.paymentPending,false);
  } finally { await mf.dispose(); await rm(dir, { recursive: true, force: true }); }
});
