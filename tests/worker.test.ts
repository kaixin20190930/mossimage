import { identity, signValue } from '../lib/server';
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions, Response as MFResponse, type Request as MFRequest } from 'miniflare';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('Workers + SQLite Durable Objects integration (no real provider calls)', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'moss-worker-'));
  await build({ entryPoints: ['tests/worker-fixture.ts'], outfile: join(temp,'worker.mjs'), bundle: true, format: 'esm', platform: 'node', target: 'es2022', external: ['cloudflare:workers','node:*'] });
  let allowProvider = false;
  let providerCalls = 0;
  let previewReads = 0;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  const outboundService = async (request: MFRequest) => {
    if (request.url === 'https://img.mosi.cn/test.png' && !request.headers.has('referer')) {
      previewReads++;
      return new MFResponse(png, {headers:{'content-type':'image/png'}});
    }
    if (!allowProvider) throw new Error('External network blocked in tests');
    providerCalls++;
    const url = new URL(request.url);
    assert.equal(url.origin, 'https://queue.fal.run');
    if (request.method === 'POST' && url.pathname === '/fal-ai/moss-image') {
      const body = await request.json() as Record<string, unknown>;
      assert.equal(body.num_images, 1); assert.equal(body.enable_safety_checker, true);
      assert.equal(body.num_inference_steps, 40); assert.equal(body.guidance_scale, 4);
      assert.deepEqual(body.image_size, {width:512,height:512});
      return MFResponse.json({request_id:'test-job'});
    }
    if (url.pathname === '/fal-ai/moss-image/requests/test-job/status') return MFResponse.json({status:'COMPLETED'});
    if (url.pathname === '/fal-ai/moss-image/requests/test-job') return MFResponse.json({images:[{url:'https://fal.media/test.png'}],seed:42,has_nsfw_concepts:[false]});
    throw new Error('Unexpected provider URL: ' + url.pathname);
  };
  const options = convertV4MiniflareOptions({
    modules: true, script: await readFile(join(temp,'worker.mjs'), 'utf8'), compatibilityDate: '2026-10-21', compatibilityFlags: ['nodejs_compat'],
    durableObjects: { GENERATION_STATE: { className: 'TestState', useSQLite: true } },
    r2Buckets: ['GENERATIONS'],
    durableObjectsPersist: join(temp,'state'), outboundService,
    bindings: { TURNSTILE_SITE_KEY: 'test', APP_SECRET: 'test-secret-32-characters-long-123456789', FAL_KEY: 'fake-key-for-mocked-test', APP_ORIGIN: 'https://mossimage.run', GENERATION_ENABLED: 'true', ACCEPT_NEW_GENERATIONS: 'true', GENERATION_PROVIDER: 'fal', DAILY_PIXEL_LIMIT: '3000000', AUTH_ENABLED: 'true' },
  });
  options.resourcePersistencePath = join(temp, 'state');
  let mf = new Miniflare(options);
  let namespace: Awaited<ReturnType<Miniflare['getDurableObjectNamespace']>>;
  function ledger(name: string) { const stub = namespace.get(namespace.idFromName(name)); return async (path: string, body: unknown) => {
    const r = await stub.fetch(`https://state.internal${path}`,{method:'POST',body:JSON.stringify(body)}); assert.equal(r.status,200); return r.json() as Promise<any>;
  }; }
  const owner='a'.repeat(64), second='b'.repeat(64);
  try {
    namespace = await mf.getDurableObjectNamespace('GENERATION_STATE');
    await t.test('www redirects to HTTPS apex preserving path and query before API processing', async () => {
      for (const path of ['/', '/guide/?source=www', '/api/generate/?test=1']) {
        const response = await mf.dispatchFetch(`https://www.mossimage.run${path}`, { redirect: 'manual' });
        assert.equal(response.status, 308);
        assert.equal(response.headers.get('location'), `https://mossimage.run${path}`);
      }
      for (const path of ['/compare/', '/free/?source=http']) {
        const response = await mf.dispatchFetch(`http://mossimage.run${path}`, { redirect: 'manual' });
        assert.equal(response.status, 308);
        assert.equal(response.headers.get('location'), `https://mossimage.run${path}`);
      }
      assert.equal(providerCalls, 0);
    });
    await t.test('legacy Base vs SFT guide redirects to the comparison page', async () => {
      for (const path of ['/guide/base-vs-sft', '/guide/base-vs-sft/?source=search']) {
        const response = await mf.dispatchFetch(`https://mossimage.run${path}`, { redirect: 'manual' });
        assert.equal(response.status, 308);
        assert.equal(response.headers.get('location'), `https://mossimage.run/compare/base-vs-sft/${path.includes('?') ? '?source=search' : ''}`);
      }
    });
    await t.test('JSON layout article consolidates into the guide preserving queries', async () => {
      for (const path of ['/blog/json-layout-ai-image-generator-guide', '/blog/json-layout-ai-image-generator-guide/?source=search']) {
        const response = await mf.dispatchFetch(`https://mossimage.run${path}`, { redirect: 'manual' });
        assert.equal(response.status, 301);
        assert.equal(response.headers.get('location'), `https://mossimage.run/guide/json-layout/${path.includes('?') ? '?source=search' : ''}`);
      }
    });
    await t.test('obsolete annual URL redirects to pricing', async () => {
      for (const path of ['/year', '/year/?source=search']) {
        const response = await mf.dispatchFetch(`https://mossimage.run${path}`, { redirect: 'manual' });
        assert.equal(response.status, 308);
        assert.equal(response.headers.get('location'), `https://mossimage.run/pricing/${path.includes('?') ? '?source=search' : ''}`);
      }
    });
    await t.test('consolidated landing pages redirect to their canonical product routes', async () => {
      const cases = [
        ['/use-cases/menu/?source=search', '/presets/menu/?source=search'],
        ['/moss-image-generator-online/', '/'],
        ['/guide/json-layout-generator/?template=poster', '/json-layout/?template=poster'],
      ] as const;
      for (const [from, to] of cases) {
        const response = await mf.dispatchFetch(`https://mossimage.run${from}`, { redirect: 'manual' });
        assert.equal(response.status, 308);
        assert.equal(response.headers.get('location'), `https://mossimage.run${to}`);
      }
    });
    await t.test('downloadable workflow JSON is explicitly excluded from indexing', async () => {
      const response = await mf.dispatchFetch('https://mossimage.run/workflows/moss-image-workflow.json');
      assert.equal(response.status, 404);
      assert.equal(response.headers.get('x-robots-tag'), 'noindex');
    });
    await t.test('concurrent anonymous preview requests reserve once',async()=>{
      const call=ledger('concurrent-user');
      const results=await Promise.all(Array.from({length:20},()=>call('/reserve',{owner,pixels:1000000})));
      assert.equal(results.filter(r=>r.allowed).length,1);
      assert.equal(results.filter(r=>!r.allowed&&r.code==='preview_limit').length,19);
    });
    await t.test('global cap is shared across users and denial consumes no personal quota',async()=>{
      const call=ledger('global-budget');
      const results=await Promise.all(Array.from({length:10},(_,i)=>call('/reserve',{owner:i.toString(16).padStart(64,'0'),pixels:1000000})));
      assert.equal(results.filter(r=>r.allowed).length,3);
      assert.equal(results.filter(r=>!r.allowed&&r.code==='budget').length,7);
    });
    await t.test('anonymous preview limit and UTC rollover',async()=>{
      const call=ledger('daily-reset'); const day=Date.parse('2026-10-21T12:00:00Z');
      await call('/test-clock',day);
      assert.deepEqual(await call('/reserve',{owner,reservationId:'1'.repeat(32),pixels:262144}),{allowed:true,remaining:0,mode:'preview'});
      await call('/test-clock',day+30000); assert.deepEqual(await call('/reserve',{owner,reservationId:'2'.repeat(32),pixels:262144}),{allowed:false,code:'preview_limit'});
      await call('/test-clock',Date.parse('2026-10-22T00:00:00Z')); assert.deepEqual(await call('/reserve',{owner,reservationId:'3'.repeat(32),pixels:262144}),{allowed:true,remaining:0,mode:'preview'});
    });
    await t.test('failed anonymous preview is refunded and can be retried',async()=>{
      const call=ledger('preview-refund');
      const previewOwner='7'.repeat(64), reservationId='8'.repeat(32), requestId='preview-job';
      assert.equal((await call('/reserve',{owner:previewOwner,reservationId,pixels:262144})).allowed,true);
      await call('/preview/link',{reservationId,requestId});
      assert.deepEqual(await call('/preview/refund',{requestId}),{refunded:true});
      assert.deepEqual(await call('/preview/refund',{requestId}),{refunded:false});
      assert.deepEqual(await call('/reserve',{owner:previewOwner,reservationId:'9'.repeat(32),pixels:262144}),{allowed:true,remaining:0,mode:'preview'});
    });
    await t.test('anonymous confirmed failures restore quota but stop after three provider attempts',async()=>{
      const call=ledger('preview-attempt-limit');
      const previewOwner='6'.repeat(64);
      for (let attempt=0;attempt<3;attempt++) {
        const reservationId=(attempt+1).toString(16).repeat(32);
        const requestId=`attempt-${attempt+1}`;
        assert.equal((await call('/reserve',{owner:previewOwner,reservationId,intentId:`550e8400-e29b-41d4-a716-44665544000${attempt}`,pixels:262144})).allowed,true);
        await call('/preview/link',{reservationId,requestId});
        assert.deepEqual(await call('/preview/refund',{requestId}),{refunded:true});
      }
      assert.deepEqual(await call('/reserve',{owner:previewOwner,reservationId:'f'.repeat(32),intentId:'550e8400-e29b-41d4-a716-446655440009',pixels:262144}),{allowed:false,code:'attempts'});
    });
    await t.test('write-ahead intent is idempotent before provider submission',async()=>{
      const call=ledger('intent-idempotency');
      const intentId='550e8400-e29b-41d4-a716-446655440000';
      assert.equal((await call('/reserve',{owner,reservationId:'a'.repeat(32),intentId,pixels:262144})).allowed,true);
      assert.deepEqual(await call('/reserve',{owner,reservationId:'b'.repeat(32),intentId,pixels:262144}),{allowed:false,code:'duplicate_intent',providerRequestId:null,outcome:'submitting'});
    });
    await t.test('failed budget reservation leaves no cooldown or personal debit',async()=>{
      const call=ledger('denied');
      await call('/reserve',{owner:'c'.repeat(64),pixels:1048576});
      await call('/reserve',{owner:'d'.repeat(64),pixels:1048576});
      assert.deepEqual(await call('/reserve',{owner:second,pixels:1048576}),{allowed:false,code:'budget'});
      assert.deepEqual(await call('/reserve',{owner:second,reservationId:'a'.repeat(32),pixels:500000}),{allowed:true,remaining:0,mode:'preview'});
    });
    await t.test('first-party funnel events validate, aggregate and expose no visitor identifiers',async()=>{
      const call=ledger('analytics');
      const now=Date.parse('2026-10-25T10:00:00Z');
      await call('/test-clock',now);
      const visitorHash='9'.repeat(64);
      await call('/analytics/record',{event:'pricing_view',visitorHash,properties:{}});
      await call('/analytics/record',{event:'pricing_view',visitorHash,properties:{}});
      await call('/analytics/record',{event:'plan_click',visitorHash,properties:{plan:'monthly'}});
      await call('/analytics/record',{event:'generation_error_view',visitorHash,properties:{errorCode:'generation_failed_refunded'}});
      const summary=await call('/analytics/summary',{days:30});
      assert.deepEqual(summary.totals,[
        {event:'generation_error_view',events:1,visitors:1},
        {event:'plan_click',events:1,visitors:1},
        {event:'pricing_view',events:2,visitors:1},
      ]);
      assert.equal(JSON.stringify(summary).includes(visitorHash),false);
      assert.deepEqual(summary.breakdowns,[
        {event:'generation_error_view',events:1,visitors:1,properties:{errorCode:'generation_failed_refunded'}},
        {event:'plan_click',events:1,visitors:1,properties:{plan:'monthly'}},
      ]);
      assert.deepEqual(summary.generationFrequency,[]);
      assert.deepEqual(summary.dailySnapshots,[]);
      assert.deepEqual(summary.gscDaily,[]);
      assert.deepEqual(summary.gscTopQueries,[]);
      assert.equal(summary.gscLastSync,null);
      assert.equal(summary.gscSync.status,'never');
      await call('/analytics/snapshot',{day:'2026-10-25',generatedAt:now+1000});
      await call('/gsc/sync-status',{status:'running',timestamp:now+1500});
      await call('/gsc/replace',{startDate:'2026-10-24',endDate:'2026-10-25',fetchedAt:now+2000,rows:[
        {day:'2026-10-25',query:'moss image generator',page:'https://mossimage.run/',clicks:2,impressions:20,ctr:0.1,position:5.5},
      ],totals:[
        {day:'2026-10-25',clicks:3,impressions:30,ctr:0.1,position:6.5},
      ]});
      await call('/gsc/inspections/replace',{inspectedAt:now+2500,rows:[
        {url:'https://mossimage.run/compare/base-vs-sft/',payload:{verdict:'PASS',coverageState:'Submitted and indexed'}},
      ]});
      await call('/gsc/sitemaps/replace',{checkedAt:now+2500,rows:[
        {path:'https://mossimage.run/sitemap.xml',payload:{lastDownloaded:'2026-10-25T09:00:00Z',errors:'0',warnings:'0'}},
      ]});
      await call('/gsc/sync-status',{status:'success',timestamp:now+3000,rowsWritten:1,totalsWritten:1,inspectedUrls:1,sitemapsChecked:1});
      const persisted=await call('/analytics/summary',{days:30});
      assert.equal(persisted.dailySnapshots.length,1);
      assert.deepEqual(persisted.dailySnapshots[0].metrics,summary.totals);
      assert.deepEqual(persisted.gscDaily,[{day:'2026-10-25',clicks:3,impressions:30,ctr:0.1,position:6.5}]);
      assert.deepEqual(persisted.gscTopQueries,[{query:'moss image generator',clicks:2,impressions:20,position:5.5}]);
      assert.equal(persisted.gscLastSync,new Date(now+3000).toISOString());
      assert.equal(persisted.gscSync.status,'success');
      assert.equal(persisted.gscSync.rowsWritten,1);
      assert.equal(persisted.gscInspections[0].verdict,'PASS');
      assert.equal(persisted.gscSitemaps[0].errors,'0');
    });
    await t.test('editing interest is deduplicated and summarized without exposing identifiers',async()=>{
      const call=ledger('editing-interest');
      const now=Date.parse('2026-11-08T10:00:00Z');
      await call('/test-clock',now);
      const visitorHash='a'.repeat(64), emailHash='b'.repeat(64), emailCipher=`${'c'.repeat(24)}.${'d'.repeat(32)}`;
      await call('/editing-interest/record',{visitorHash,choices:{styleChange:true,selectiveRepaint:false,textReplacement:true,compositionChange:false,other:false},note:'First request',emailHash,emailCipher});
      await call('/editing-interest/record',{visitorHash,choices:{styleChange:false,selectiveRepaint:true,textReplacement:false,compositionChange:false,other:false},note:'Updated request'});
      const summary=await call('/analytics/summary',{days:30});
      assert.deepEqual(summary.editingInterest,{submissions:1,emails:1,style_change:0,selective_repaint:1,text_replacement:0,composition_change:0,other_choice:0});
      assert.equal(JSON.stringify(summary).includes(visitorHash),false);
      assert.equal(JSON.stringify(summary).includes(emailCipher),false);
    });
    await t.test('only a cluster of depleted, multi-network starter accounts challenges the next free user before reservation',async()=>{
      const call=ledger('starter-check');
      let time=Date.now();
      for(let i=1;i<=3;i++) {
        const userId=String(i).repeat(64), email='user'+i+'@sample.test';
        await call('/test-clock', time+=61000);
        await call('/auth/request',{email,codeHash:second,owner});
        const auth=await call('/auth/verify',{email,codeHash:second,userId,sessionHash:userId});
        assert.equal(auth.account.starterCredits,3);
        for(let j=0;j<3;j++) {
          await call('/test-clock',time+=31000);
          const job={intentId:crypto.randomUUID(),userId,owner:String(j+1).repeat(64),pixels:262144};
          const res=await call('/reserve',job);
          if(i===3) {
            assert.equal(res.code,'starter_check');
            assert.equal((await call('/session',{sessionHash:userId})).account.starterCredits,3);
            assert.equal((await call('/reserve',{...job,starterVerified:true})).account.starterCredits,2);
            break;
          }
          assert.equal(res.allowed,true);
          await call('/intent/resolve',{intentId:job.intentId,outcome:'completed',creditAction:'consumed'});
        }
      }
    });
    await t.test('starter grants resist replay, and same-network observation never blocks grants',async()=>{
      const call=ledger('starter-observation');
      const now=Date.parse('2026-12-20T08:00:00Z');
      for (let i=1;i<=5;i++) {
        await call('/test-clock',now+i*61000);
        const userId=String(i).repeat(64),email=`demo${i}@example.com`,codeHash=second;
        const auth={email,codeHash,userId,sessionHash:userId,observation:{browser:i===3?second:owner,network:owner}};
        await call('/auth/request',{email,codeHash,owner});
        const replies=await Promise.all([call('/auth/verify',auth),call('/auth/verify',auth)]);
        assert.equal(replies.filter(x=>x.starterGranted).length,1);
        assert.equal(replies.find(x=>x.verified).account.starterCredits,3);
        if(i<=2) {
          const intentId=crypto.randomUUID();
          await call('/reserve',{userId,owner,intentId,reservationId:String(i).repeat(32),pixels:262144});
          await call('/intent/resolve',{intentId,outcome:'completed',creditAction:'consumed'});
          assert.equal((await call('/session',{sessionHash:userId,includeBalanceStatus:true})).account.pendingJobs,1);
        }
      }
      const result=await call('/analytics/summary',{days:7});
      assert.deepEqual(result.commerce.starterDailyUTC,[{day:'2026-12-20',observed:5,would_hold:2}]);
      assert.equal(JSON.stringify(result).includes(owner),false);
    });
    await t.test('account credits, refunds and billing grants are atomic and idempotent',async()=>{
      const call=ledger('account-credit-ledger');
      const email='buyer@example.com', codeHash='c'.repeat(64), userId='d'.repeat(64), sessionHash='e'.repeat(64);
      assert.deepEqual(await call('/auth/request',{email,codeHash,owner}),{accepted:true});
      const verified=await call('/auth/verify',{email,codeHash,userId,sessionHash});
      assert.equal(verified.verified,true); assert.equal(verified.account.starterCredits,3);
      const reservationId='f'.repeat(32);
      const reserved=await call('/reserve',{owner,userId,reservationId,pixels:1048576});
      assert.equal(reserved.allowed,true); assert.equal(reserved.account.starterCredits,2);
      assert.deepEqual(await call('/job/refund',{reservationId}),{refunded:true});
      assert.deepEqual(await call('/job/refund',{reservationId}),{refunded:false});
      const session=await call('/session',{sessionHash}); assert.equal(session.account.starterCredits,3);

      const pack={eventId:'evt_pack',action:'pack',userId,paymentId:'pi_pack',customerId:'cus_test'};
      assert.equal((await call('/billing/event',pack)).account.packCredits,30);
      assert.deepEqual(await call('/billing/event',pack),{duplicate:true});
      assert.equal((await call('/billing/event',{eventId:'evt_refund',action:'refund_purchase',paymentId:'pi_pack'})).account.packCredits,0);

      const day=86400000, start=Date.now(), periodEnd=start+28*day;
      const sub={subscriptionId:'sub_test',userId,plan:'monthly'};
      assert.equal((await call('/billing/event',{...sub,eventId:'evt_monthly',action:'subscription_start',paymentId:'in_start',periodStart:start,periodEnd})).account.subscriptionCredits,80);
      await call('/test-clock',periodEnd+60000);
      const sync=await call('/billing/event',{...sub,eventId:'evt_sync',action:'subscription_sync',periodEnd:periodEnd+31*day});
      assert.equal(sync.account.subscriptionCredits,0);
      const renew={...sub,action:'subscription_renew',paymentId:'in_renew_1',periodStart:periodEnd,periodEnd:periodEnd+31*day};
      assert.equal((await call('/billing/event',{...renew,eventId:'evt_renew_1'})).account.subscriptionCredits,160);
      assert.deepEqual(await call('/billing/event',{...renew,eventId:'evt_duplicate_invoice'}),{duplicate:true});
      assert.deepEqual(await call('/billing/event',{...renew,eventId:'evt_same_period',paymentId:'in_same'}),{ignored:true});
      const subscriptionReservation='0'.repeat(32);
      const usedSubscription=await call('/reserve',{owner,userId,reservationId:subscriptionReservation,pixels:262144});
      assert.equal(usedSubscription.account.subscriptionCredits,159);
      assert.equal(usedSubscription.account.starterCredits,3);
      assert.equal(usedSubscription.account.packCredits,0);
      const usage=async()=> (await call('/account/dashboard',{userId})).billing.usage;
      assert.deepEqual(await usage(),{usedThisCycle:0,pending:1,cycleStart:periodEnd});
      await call('/job/refund',{reservationId:subscriptionReservation});
      assert.deepEqual(await usage(),{usedThisCycle:0,pending:0,cycleStart:periodEnd});
      await call('/test-clock',periodEnd+120000);
      const paidJob={reservationId:'a'.repeat(32),requestId:'paid-image'};
      await call('/reserve',{owner,userId,...paidJob,pixels:262144});
      await call('/job/link',{...paidJob,prompt:'Product image',mode:'text',size:'square'});
      await call('/job/complete',paidJob);
      assert.equal((await usage()).usedThisCycle,1);
      await call('/test-clock',renew.periodEnd+day);
      assert.equal((await call('/billing/event',{...renew,eventId:'evt_gap',paymentId:'in_gap',periodStart:renew.periodEnd+day,periodEnd:renew.periodEnd+31*day})).account.subscriptionCredits,80);
    });
    await t.test('generation history is private, listable and deletable by its account owner',async()=>{
      const call=ledger('generation-history');
      const email='history@example.com', codeHash='1'.repeat(64), userId='2'.repeat(64), sessionHash='3'.repeat(64);
      await call('/auth/request',{email,codeHash,owner});
      await call('/auth/verify',{email,codeHash,userId,sessionHash});
      const reservationId='4'.repeat(32), requestId='history-job';
      assert.equal((await call('/reserve',{owner,userId,reservationId,pixels:1048576})).allowed,true);
      await call('/job/link',{reservationId,requestId,prompt:'A private test prompt',mode:'text',size:'square',seed:42});
      await call('/generation/complete',{requestId,imageKey:`${userId}/history-job.png`,seed:84});
      const dashboard=await call('/account/dashboard',{userId});
      assert.equal(dashboard.generations.length,1);
      assert.equal(dashboard.generations[0].prompt,'A private test prompt');
      assert.equal(dashboard.generations[0].result_seed,84);
      assert.equal((await call('/generation/get',{userId:'5'.repeat(64),requestId})).generation,null);
      assert.deepEqual(await call('/generation/delete',{userId,requestId}),{deleted:true,imageKey:`${userId}/history-job.png`});
      assert.equal((await call('/account/dashboard',{userId})).generations.length,0);
    });
    await t.test('account data can be exported and permanently deleted',async()=>{
      const call=ledger('account-data-controls');
      const email='privacy@example.com', codeHash='6'.repeat(64), userId='7'.repeat(64), sessionHash='8'.repeat(64);
      await call('/auth/request',{email,codeHash,owner});
      await call('/auth/verify',{email,codeHash,userId,sessionHash});
      const exported=await call('/account/export',{userId});
      assert.equal(exported.account.email,email);
      assert.equal(exported.pendingJobs,0);
      assert.deepEqual(await call('/account/delete',{userId}),{deleted:true});
      assert.equal((await call('/session',{sessionHash})).account,null);
      assert.equal((await call('/account/export',{userId})).account,null);
      await call('/test-clock',Date.now()+61000);
      const secondCode='9'.repeat(64), secondSession='a'.repeat(64);
      await call('/auth/request',{email,codeHash:secondCode,owner});
      const registeredAgain=await call('/auth/verify',{email,codeHash:secondCode,userId,sessionHash:secondSession});
      assert.equal(registeredAgain.account.starterCredits,0);
    });
    await t.test('official dispatch is claimed once and refunded previews do not replenish its cost budget',async()=>{
      const call=ledger('official-budget');
      await call('/test-clock',Date.parse('2026-12-16T10:00:00Z'));
      const submit=async(n:number)=>{
        const reservationId=n.toString(16).padStart(32,'0');
        const intentId=`00000000-0000-4000-8000-${n.toString().padStart(12,'0')}`;
        const requestId=`moss-${n}`;
        const result=await call('/reserve',{owner:n.toString(16).padStart(64,'0'),pixels:262144,reservationId,intentId});
        assert.equal(result.allowed,true);
        await call('/submission/link',{intentId,reservationId,requestId,provider:'moss',preview:true,prompt:'A menu',mode:'text',size:'square'});
        return requestId;
      };
      for(let n=1;n<=20;n++){
        const requestId=await submit(n);
        assert.deepEqual(await call('/official/claim',{requestId}),{claimed:true});
        assert.deepEqual(await call('/official/claim',{requestId}),{claimed:false});
        await call('/preview/refund',{requestId});
      }
      assert.deepEqual((await call('/analytics/summary',{days:7})).commerce.freeDispatchUTC,[{day:'2026-12-16',guest:20,starter:0,retries:0}]);
      const requestId=await submit(21);
      assert.deepEqual(await call('/official/claim',{requestId}),{claimed:false,budgetExceeded:true});
      const userId='d'.repeat(64),email='budget@example.com',codeHash='c'.repeat(64),sessionHash='e'.repeat(64);
      await call('/auth/request',{email,codeHash,owner});
      await call('/auth/verify',{email,codeHash,userId,sessionHash});
      await call('/billing/event',{eventId:'evt_paid_budget',action:'pack',userId,paymentId:'pi_budget'});
      // Spend starter credits first, so this reservation uses purchased credit.
      for(let n=0;n<3;n++){
        await call('/test-clock',Date.parse('2026-12-16T10:00:00Z')+(n+1)*31000);
        assert.equal((await call('/reserve',{owner,userId,pixels:262144})).allowed,true);
      }
      await call('/test-clock',Date.parse('2026-12-16T10:03:00Z'));
      const id='00000000-0000-4000-8000-000000000099',res='f'.repeat(32);
      assert.equal((await call('/reserve',{owner,userId,pixels:262144,intentId:id,reservationId:res})).allowed,true);
      await call('/submission/link',{intentId:id,reservationId:res,requestId:'moss-paid',provider:'moss',prompt:'A menu',mode:'text',size:'square'});
      assert.deepEqual(await call('/official/claim',{requestId:'moss-paid'}),{claimed:true});
    });
    await t.test('image events require a served result and matching owner, and count only once per task',async()=>{
      const call=ledger('image-delivery');
      const visitorHash='d'.repeat(64);
      for (const [index,event] of ['image_loaded','image_load_failed'].entries()) {
        const intentId=crypto.randomUUID(),requestId='moss-'+index,reservationId=String(index).repeat(32);
        const network=index ? second : owner;
        await call('/reserve',{owner:network,pixels:262144,reservationId,intentId});
        await call('/submission/link',{intentId,reservationId,requestId,provider:'moss',preview:true,prompt:'A menu',mode:'text',size:'square'});
        await call('/intent/resolve',{requestId,outcome:'completed'});
        await call('/result',{requestId,result:{status:'COMPLETED',image:'https://example.com/image.png'}});
        const signal={event,visitorHash,owner:network,properties:{intentId}};
        await call('/analytics/record',signal);
        await call('/poll',{requestId});
        await call('/analytics/record',{...signal,owner:'c'.repeat(64)});
        assert.equal((await call('/analytics/summary',{days:1})).totals.length,index);
        await call('/analytics/record',signal);
        await call('/poll',{requestId});
        await call('/analytics/record',signal);
        await call('/analytics/record',{...signal,event:'image_load_failed'});
      }
      const summary=await call('/analytics/summary',{days:1});
      assert.deepEqual(summary.totals.map((r:{event:string;events:number})=>[r.event,r.events]),[['image_load_failed',1],['image_loaded',1]]);
      assert.deepEqual(summary.breakdowns,[]);
    });
    await t.test('poster reuse excludes immature browsers, revisions, and out-of-window loads',async()=>{
      const call=ledger('poster-reuse');
      const start=Date.parse('2027-01-02T12:00:00Z'), day=86400000;
      const load=(browser:string,edition:string)=>call('/analytics/record',{event:'layout_reloaded',visitorHash:browser.repeat(64),properties:{origin:'guide',example:'night-jazz-v1',edition}});
      await call('/test-clock',start);
      await load('a','custom');await load('b','custom');
      await call('/test-clock',start+day);
      await load('a','next');await load('b','revision');
      await call('/test-clock',start+8*day);
      await load('b','next');await load('c','custom');
      assert.deepEqual((await call('/analytics/summary',{days:14})).series,{delivered:3,mature:2,repeated:1});
    });
    await t.test('poll lease, result cache and one-hour expiry',async()=>{
      const call=ledger('cache');const now=Date.now();await call('/test-clock',now);
      assert.deepEqual(await call('/poll',{requestId:'job'}),{acquired:true});
      assert.deepEqual(await call('/poll',{requestId:'job'}),{acquired:false});
      await call('/test-clock',now+15000);assert.deepEqual(await call('/poll',{requestId:'job'}),{acquired:true});
      const result={status:'COMPLETED',image:'https://example.com/result.png'};
      await call('/result',{requestId:'job',result});assert.deepEqual(await call('/poll',{requestId:'job'}),{cached:result});
      await call('/test-clock',now+3615000);assert.deepEqual(await call('/poll',{requestId:'job'}),{acquired:true});
    });
    await t.test('public API rejects wrong origins, invalid input, bad tokens and unsupported methods',async()=>{
      const post=(origin:string,body:unknown)=>mf.dispatchFetch('https://mossimage.run/api/generate/',{method:'POST',headers:{origin,'content-type':'application/json','cf-connecting-ip':'203.0.113.5'},body:JSON.stringify(body)});
      assert.equal((await post('https://foreign.invalid',{})).status,403);
      assert.equal((await post('https://mossimage.run',{})).status,400);
      assert.equal((await post('https://mossimage.run',{prompt:'test',mode:'text',size:'4k'})).status,400);
      assert.equal((await mf.dispatchFetch('https://mossimage.run/api/generate/status/?token=bad')).status,403);
      assert.equal((await mf.dispatchFetch('https://mossimage.run/api/generate/')).status,405);
      assert.equal((await mf.dispatchFetch('https://mossimage.run/reserve')).status,404);
    });
    await t.test('analytics API accepts only same-origin allowlisted anonymous events',async()=>{
      const payload={event:'generate_submit',visitorId:'550e8400-e29b-41d4-a716-446655440000',properties:{mode:'text',size:'square'}};
      const send=(origin:string,body:unknown)=>mf.dispatchFetch('https://mossimage.run/api/analytics/',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
      assert.equal((await send('https://mossimage.run',payload)).status,204);
      assert.equal((await send('https://mossimage.run',{...payload,event:'studio_view',properties:{source:'example'}})).status,204);
      assert.equal((await send('https://mossimage.run',{...payload,event:'quick_start_select',properties:{example:'bilingual-menu'}})).status,204);
      assert.equal((await send('https://mossimage.run',{...payload,event:'generation_error_view',properties:{errorCode:'generation_status_uncertain'}})).status,204);
      assert.equal((await send('https://mossimage.run',{...payload,event:'layout_render',properties:{origin:'preset',edition:'next',example:'night-jazz-v1'}})).status,204);
      assert.equal((await send('https://mossimage.run',{...payload,event:'layout_render',properties:{origin:'private title'}})).status,400);
      assert.equal((await send('https://foreign.invalid',payload)).status,403);
      assert.equal((await send('https://mossimage.run',{...payload,properties:{prompt:'private'}})).status,400);
      assert.equal((await mf.dispatchFetch('https://mossimage.run/api/analytics/summary/')).status,403);
    });
    await t.test('mocked fal queue submission, owner-bound status and cached result',async()=>{
      allowProvider = true;
      const response=await mf.dispatchFetch('https://mossimage.run/api/generate/',{method:'POST',headers:{origin:'https://mossimage.run','content-type':'application/json','cf-connecting-ip':'203.0.113.8'},body:JSON.stringify({prompt:'A botanical poster',mode:'text',size:'square',guidanceScale:4,steps:40})});
      assert.equal(response.status,202,await response.clone().text());
      const job=await response.json() as {token:string;remaining:number;preview:boolean};assert.equal(job.remaining,0);assert.equal(job.preview,true);
      const url=`https://mossimage.run/api/generate/status/?token=${encodeURIComponent(job.token)}`;
      assert.equal((await mf.dispatchFetch(url,{headers:{'cf-connecting-ip':'203.0.113.9'}})).status,403);
      for(let i=0;i<2;i++) { const r=await mf.dispatchFetch(url,{headers:{'cf-connecting-ip':'203.0.113.8'}});assert.equal(r.status,200,await r.clone().text());assert.deepEqual(await r.json(),{status:'COMPLETED',image:'https://fal.media/test.png',seed:42}); }
      const call=ledger('generation-ledger-v1');
      await call('/test-clock',Date.now()+31*60000);
      const summary=await call('/analytics/summary',{days:30});
      assert.deepEqual(summary.generationReliability,{matured:1,completed:1,failed:0,unresolved:0,safety:0});
    });
    assert.equal(providerCalls, 3);
    allowProvider = false;
    await t.test('anonymous preview serves the same private PNG for display and download',async()=>{
      const call=ledger('generation-ledger-v1');
      const headers={'cf-connecting-ip':'203.0.113.11',referer:'https://mossimage.run/'};
      const guest=identity(new Request('https://mossimage.run/',{headers}),{APP_SECRET:'test-secret-32-characters-long-123456789'});
      const job={owner:guest,reservationId:'e'.repeat(32),intentId:crypto.randomUUID(),requestId:'moss-'+crypto.randomUUID(),preview:true,provider:'moss',pixels:262144};
      assert.equal((await call('/reserve',job)).allowed,true);
      await call('/submission/link',job);
      await call('/official/output',{...job,image:'https://img.mosi.cn/test.png'});
      const worker=await mf.getWorker();
      await worker.queue('mock',[{id:'preview',timestamp:new Date(),attempts:1,body:job}]);
      const {cached}=await call('/poll',job);
      assert.equal(cached.status,'COMPLETED');
      assert.match(cached.image,/^\/api\/generate\/preview\//);
      const url='https://mossimage.run'+cached.image;
      assert.equal((await mf.dispatchFetch(url,{headers:{'cf-connecting-ip':'203.0.113.12'}})).status,403);
      for(let i=0;i<2;i++) {
        const response=await mf.dispatchFetch(url,{headers});
        assert.equal(response.status,200);
        assert.deepEqual(Buffer.from(await response.arrayBuffer()),png);
      }
      assert.equal(previewReads,1);
    });
    await t.test('the original browser can resume a private preview after changing network and signing in',async()=>{
      const call=ledger('generation-ledger-v1');
      const origin='https://mossimage.run', ip='203.0.113.55', secret={APP_SECRET:'test-secret-32-characters-long-123456789'};
      const headers={'cf-connecting-ip':ip,origin,'content-type':'application/json'};
      const response=await mf.dispatchFetch(origin+'/api/generate/',{method:'POST',headers,body:JSON.stringify({prompt:'A menu',mode:'text',size:'square'})});
      assert.equal(response.status,202);
      const {intentId,token}=await response.json() as {intentId:string;token:string};
      const cookie=response.headers.get('set-cookie')!.split(';')[0];
      const sameIP=await mf.dispatchFetch(origin+'/api/generate/intent/?id='+intentId,{headers});
      assert.equal(sameIP.status,404);
      const jobId=JSON.parse(Buffer.from(token.split('.')[0],'base64url').toString()).requestId;
      const worker=await mf.getWorker();
      await call('/official/output',{requestId:jobId,image:'https://img.mosi.cn/test.png',preview:true});
      const owner=JSON.parse(Buffer.from(token.split('.')[0],'base64url').toString()).owner;
      await worker.queue('mock',[{id:'resume',timestamp:new Date(),attempts:1,body:{requestId:jobId,owner,preview:true}}]);
      const email='mobile@example.org',sessionHash=signValue('mobile','session',secret);
      await call('/auth/request',{email,codeHash:second,owner:second});
      await call('/auth/verify',{email,codeHash:second,userId:second,sessionHash});
      const moved={...headers,'cf-connecting-ip':'203.0.113.56',cookie:cookie+'; moss_session=mobile'};
      const restored=await mf.dispatchFetch(origin+'/api/generate/intent/?id='+intentId,{headers:moved});
      assert.equal(restored.status,200);
      const status=origin+'/api/generate/status/?token='+encodeURIComponent(token);
      assert.equal((await mf.dispatchFetch(status,{headers})).status,403);
      const result=await mf.dispatchFetch(status,{headers:moved});
      const {image}=await result.json() as {image:string};
      assert.equal((await mf.dispatchFetch(origin+image,{headers:moved})).status,200);
      assert.equal((await mf.dispatchFetch(origin+image,{headers})).status,403);
      const repeat=await mf.dispatchFetch(origin+'/api/generate/',{method:'POST',headers,body:JSON.stringify({prompt:'A menu',mode:'text',size:'square'})});
      assert.equal(repeat.status,429);
    });
    await t.test('state survives runtime restart',async()=>{
      const call=ledger('persistence');const result={status:'COMPLETED',seed:123};await call('/result',{requestId:'saved',result});
      await mf.dispose();mf=new Miniflare(options);
      const ns=await mf.getDurableObjectNamespace('GENERATION_STATE');
      const r=await ns.get(ns.idFromName('persistence')).fetch('https://state.internal/poll',{method:'POST',body:JSON.stringify({requestId:'saved'})});
      assert.deepEqual(await r.json(),{cached:result});
    });
  } finally { await mf.dispose();await rm(temp,{recursive:true,force:true}); }
});
