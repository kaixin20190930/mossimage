import { z } from 'zod';
import type { Env } from './env';
import { acceptingCheckouts, paymentsConfigured, sessionAccount } from './account';
import { stateCall } from './state';
import { verifyStripeSignature } from './stripe-signature';
import { printableMenuReferral } from './referral';

type Plan = 'pack' | 'monthly' | 'annual';
const checkoutSchema = z.object({ plan: z.enum(['pack', 'monthly', 'annual']),
  attempt: z.string().uuid().optional(), entry: z.enum(['home','pricing','preview','empty']).optional(),
  accountId: z.string().optional(), series: z.literal('next_show').optional(),
}).strict();

const catalog: Record<Plan, { envKey: keyof Env; mode: 'payment' | 'subscription' }> = {
  pack: { envKey: 'STRIPE_PRICE_CREDIT_PACK_30', mode: 'payment' },
  monthly: { envKey: 'STRIPE_PRICE_PRO_MONTHLY_80', mode: 'subscription' },
  annual: { envKey: 'STRIPE_PRICE_PRO_ANNUAL_800', mode: 'subscription' },
};

function sameOrigin(request: Request, env: Env) {
  return request.headers.get('origin') === env.APP_ORIGIN;
}

async function stripe(env: Env, path: string, form: URLSearchParams, idempotencyKey?: string) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${env.STRIPE_SECRET_KEY}:`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body: form,
  });
  const body = await response.json() as {
    id?: string;
    url?: string;
    error?: { message?: string; type?: string; code?: string; param?: string };
  };
  if (!response.ok) {
    console.error(JSON.stringify({
      event: 'stripe_api_failed', path, status: response.status,
      type: body.error?.type, code: body.error?.code, param: body.error?.param,
      message: body.error?.message,
    }));
    throw new Error(body.error?.message || 'Stripe request failed');
  }
  return body;
}

export async function deleteStripeCustomer(env: Env, customerId: string) {
  if (!env.STRIPE_SECRET_KEY || !/^cus_[a-zA-Z0-9]+$/.test(customerId)) throw new Error('Billing account cannot be deleted.');
  const response = await fetch(`https://api.stripe.com/v1/customers/${encodeURIComponent(customerId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Basic ${Buffer.from(`${env.STRIPE_SECRET_KEY}:`).toString('base64')}` },
  });
  const body = await response.json() as { deleted?: boolean; error?: { message?: string; type?: string; code?: string } };
  if (!response.ok || !body.deleted) {
    console.error(JSON.stringify({ event: 'stripe_customer_delete_failed', status: response.status, type: body.error?.type, code: body.error?.code }));
    throw new Error(body.error?.message || 'Billing account could not be deleted.');
  }
}

export async function createCheckout(request: Request, env: Env) {
  if (!acceptingCheckouts(env)) return Response.json({ code: 'checkout_paused', error: 'New purchases are temporarily paused while image generation is under maintenance.' }, { status: 503 });
  if (!sameOrigin(request, env)) return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  const user = await sessionAccount(request, env);
  if (!user) return Response.json({ error: 'Sign in before purchasing credits.' }, { status: 401 });
  if (user.paymentPending) return Response.json({ error: 'Payment received. Please wait while we check your credits.' }, { status: 409 });
  if (user.frozen) return Response.json({ error: 'Purchases are unavailable for this account. Contact support.' }, { status: 403 });
  let input: z.infer<typeof checkoutSchema>;
  try { input = checkoutSchema.parse(await request.json()); }
  catch { return Response.json({ error: 'Unknown plan.' }, { status: 400 }); }
  if (input.accountId && input.accountId !== user.id) return Response.json({ error: 'Your account changed. Select the plan again.' }, { status: 409 });
  const item = catalog[input.plan];
  const price = String(env[item.envKey] || '');
  const form = new URLSearchParams({
    mode: item.mode,
    'line_items[0][price]': price,
    'line_items[0][quantity]': '1',
    client_reference_id: user.id,
    success_url: `${env.APP_ORIGIN}/pricing/?checkout=success`,
    cancel_url: `${env.APP_ORIGIN}/pricing/?checkout=cancelled`,
    'metadata[user_id]': user.id,
    'metadata[plan]': input.plan,
  });
  if (input.attempt) form.set('metadata[checkout_attempt]',input.attempt);
  if (input.entry) form.set('metadata[entry]',input.entry);
  if (input.entry==='empty' && input.plan==='pack' && input.series) form.set('metadata[series]',input.series);
  const referral = printableMenuReferral(request, env);
  if (referral) {
    form.set('metadata[referral_source]', 'printablemenu');
    form.set('metadata[referral_visitor]', referral.visitorHash);
  }
  if (user.stripeCustomerId) form.set('customer', user.stripeCustomerId);
  else form.set('customer_email', user.email);
  if (item.mode === 'payment') {
    form.set('payment_intent_data[metadata][user_id]', user.id);
    form.set('payment_intent_data[metadata][plan]', input.plan);
  } else {
    form.set('subscription_data[metadata][user_id]', user.id);
    form.set('subscription_data[metadata][plan]', input.plan);
  }
  try {
    const session = await stripe(env, 'checkout/sessions', form, input.attempt ? `moss-${user.id}-${input.attempt}` : undefined);
    if (!session.url) throw new Error('Missing Checkout URL');
    if (referral) await stateCall(env, '/analytics/record', { event: 'printablemenu_checkout_open', visitorHash: referral.visitorHash, properties: { plan: input.plan } }).catch(() => console.warn('referral_measurement_unavailable'));
    return Response.json({ url: session.url });
  } catch {
    return Response.json({ error: 'Checkout could not be started. Please try again.' }, { status: 502 });
  }
}

export async function createPortal(request: Request, env: Env) {
  if (!paymentsConfigured(env)) return Response.json({ error: 'Billing management is not available yet.' }, { status: 503 });
  if (!sameOrigin(request, env)) return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  const user = await sessionAccount(request, env);
  if (!user?.stripeCustomerId) return Response.json({ error: 'No billing account was found.' }, { status: 404 });
  try {
    const session = await stripe(env, 'billing_portal/sessions', new URLSearchParams({
      customer: user.stripeCustomerId,
      return_url: `${env.APP_ORIGIN}/pricing/`,
    }));
    if (!session.url) throw new Error('Missing portal URL');
    return Response.json({ url: session.url });
  } catch {
    return Response.json({ error: 'Billing management could not be opened.' }, { status: 502 });
  }
}

type StripeObject = {
  id?: string; mode?: string; payment_status?: string; customer?: string;
  subscription?: string | { id?: string }; payment_intent?: string | { id?: string };
  invoice?: string | { id?: string }; billing_reason?: string; cancel_at_period_end?: boolean;
  amount?: number; amount_refunded?: number; amount_total?: number; currency?: string;
  metadata?: Record<string, string>; status?: string;
  subscription_details?: { metadata?: Record<string, string> };
  lines?: { data?: Array<{
    period?: { start?: number; end?: number };
    price?: { id?: string }; pricing?: { price_details?: { price?: string } };
    proration?: boolean; parent?: { subscription_item_details?: { proration?: boolean } };
  }> };
  parent?: { subscription_details?: { subscription?: string; metadata?: Record<string, string> } };
};
type StripeEvent = { id: string; type: string; created?: number; data: { object: StripeObject } };

function stripeId(value: string | { id?: string } | undefined) {
  return typeof value === 'string' ? value : value?.id;
}

export async function stripeWebhook(request: Request, env: Env) {
  if (!env.STRIPE_WEBHOOK_SECRET) return new Response('Webhook not configured', { status: 503 });
  const payload = await request.text();
  const signature = request.headers.get('stripe-signature') || '';
  if (!verifyStripeSignature(payload, signature, env.STRIPE_WEBHOOK_SECRET)) return new Response('Invalid signature', { status: 400 });
  let event: StripeEvent;
  try { event = JSON.parse(payload) as StripeEvent; }
  catch { return new Response('Invalid event', { status: 400 }); }
  const object = event.data.object;
  try {
    if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type) && object.payment_status === 'paid') {
      const userId = object.metadata?.user_id;
      const plan = object.metadata?.plan as Plan | undefined;
      if (plan === 'pack' || plan === 'monthly' || plan === 'annual') {
        await stateCall(env, '/billing/receipt', {
          sessionId: object.id, userId, plan, attempt: object.metadata?.checkout_attempt,
          // Signed checkout origin only. Never use this tag to grant credits.
          entry: plan==='pack' && object.metadata?.entry==='empty' && object.metadata.series==='next_show'
            ? 'empty_next_show' : object.metadata?.entry,
          paymentId: stripeId(plan === 'pack' ? object.payment_intent : object.invoice),
          paidAt: (event.created || 0) * 1000,
        });
      }
      if (plan === 'pack') {
        await stateCall(env, '/billing/event', { eventId: event.id, action: 'pack', userId, customerId: object.customer, paymentId: stripeId(object.payment_intent) });
      }
      if (object.metadata?.referral_source === 'printablemenu' && /^[a-f0-9]{64}$/.test(object.metadata.referral_visitor || '')) {
        await stateCall(env, '/referral/paid', {
          sessionId: object.id, visitor: object.metadata.referral_visitor, plan,
          paymentId: stripeId(object.payment_intent), invoiceId: stripeId(object.invoice),
          amount: object.amount_total, currency: object.currency, paidAt: (event.created || 0) * 1000,
        });
      }
    } else if (event.type === 'invoice.paid' && ['subscription_create', 'subscription_cycle'].includes(object.billing_reason || '')) {
      // Only a paid recurring line establishes the entitlement. Checkout can arrive before or after it.
      const details = object.parent?.subscription_details;
      const metadata = details?.metadata ?? object.subscription_details?.metadata;
      const subscriptionId = details?.subscription || stripeId(object.subscription);
      const lines = (object.lines?.data || []).filter(line => {
        if (line.proration || line.parent?.subscription_item_details?.proration) return false;
        const price = line.pricing?.price_details?.price || line.price?.id;
        return price && (price === env.STRIPE_PRICE_PRO_MONTHLY_80 || price === env.STRIPE_PRICE_PRO_ANNUAL_800);
      });
      if (!lines.length && !['monthly','annual'].includes(metadata?.plan || '')) return Response.json({ received: true, ignored: true });
      if (lines.length !== 1 || !subscriptionId) throw new Error('Unmatched subscription line');
      const line = lines[0];
      const plan = (line.pricing?.price_details?.price || line.price?.id) === env.STRIPE_PRICE_PRO_MONTHLY_80 ? 'monthly' : 'annual';
      await stateCall(env, '/billing/event', {
        eventId: event.id, action: object.billing_reason === 'subscription_create' ? 'subscription_start' : 'subscription_renew',
        subscriptionId, paymentId: object.id, userId: metadata?.user_id, customerId: object.customer, plan,
        periodStart: Number(line.period?.start) * 1000, periodEnd: Number(line.period?.end) * 1000,
      });
    } else if (event.type === 'customer.subscription.created' || event.type === 'customer.subscription.updated') {
      const plan = object.metadata?.plan as Plan | undefined;
      if (plan !== 'monthly' && plan !== 'annual') return Response.json({ received: true, ignored: true });
      await stateCall(env, '/billing/event', {
        eventId: event.id, action: 'subscription_sync', userId: object.metadata?.user_id,
        subscriptionId: object.id, plan, customerId: object.customer,
        status: object.status, cancelAtEnd: object.cancel_at_period_end,
      });
    } else if (event.type === 'customer.subscription.deleted') {
      await stateCall(env, '/billing/event', { eventId: event.id, action: 'subscription_cancel', subscriptionId: object.id });
    } else if (event.type === 'charge.refunded') {
      await stateCall(env, '/referral/refund', { paymentId: stripeId(object.payment_intent), invoiceId: stripeId(object.invoice), amount: object.amount_refunded });
      if (object.amount && object.amount_refunded && object.amount_refunded >= object.amount) await stateCall(env, '/billing/event', { eventId: event.id, action: 'refund_purchase', paymentId: stripeId(object.invoice) || stripeId(object.payment_intent) });
    } else if (event.type === 'charge.dispute.created') {
      await stateCall(env, '/billing/event', { eventId: event.id, action: 'freeze', userId: object.metadata?.user_id, paymentId: stripeId(object.payment_intent) });
    } else {
      return Response.json({ received: true, ignored: true });
    }
    return Response.json({ received: true });
  } catch {
    console.error(JSON.stringify({ event: 'stripe_webhook_failed', type: event.type, eventId: event.id }));
    return new Response('Webhook processing failed', { status: 500 });
  }
}
