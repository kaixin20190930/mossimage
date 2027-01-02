'use client';

import { paidPlans, type PaidPlanId } from './plans';
import type { SeriesTags } from './series-events';
import { track } from './analytics';

export const entries = ['home', 'pricing', 'preview', 'empty'] as const;
export type Selection = { plan: PaidPlanId; entry: typeof entries[number]; expires: number; tags?:SeriesTags };
const key = 'moss-selected-plan';

export function selectPlan(plan: PaidPlanId, entry: Selection['entry'], tags?:SeriesTags) {
  track('plan_click', { plan, entry,...tags });
  if (entry === 'empty' || entry === 'preview') track('upgrade_pack_click', { plan, entry,...tags });
  window.dispatchEvent(new CustomEvent('moss-buy', { detail: { plan, entry, tags, expires: Date.now() + 900000 } }));
}

export function saveSelection(selection?: Selection) {
  try {
    if (selection) sessionStorage.setItem(key, JSON.stringify(selection));
    else sessionStorage.removeItem(key);
    return true;
  } catch { return false; }
}

export function loadSelection(): Selection | undefined {
  try {
    const item = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (item && paidPlans.some(p => p.id === item.plan) && entries.includes(item.entry)
      && Number.isSafeInteger(item.expires) && item.expires > Date.now() && item.expires <= Date.now() + 900000
      && location.pathname === (item.entry === 'pricing' ? '/pricing/' : '/')) {
      return { plan: item.plan, entry: item.entry, expires: item.expires };
    }
  } catch { /* Continue without storage. */ }
  saveSelection();
}

// A return is not proof of payment. Only a matching account ledger entry clears pending.
const pendingKey = 'moss-checkout-pending';
export function pendingCheckout() {
  try { return sessionStorage.getItem(pendingKey) || ''; } catch { return ''; }
}
export function rememberCheckout(id?: string) {
  try {
    if (id) sessionStorage.setItem(pendingKey, id);
    else sessionStorage.removeItem(pendingKey);
  } catch { /* The account page still works without storage. */ }
}

export async function readAccount() {
  const attempt = pendingCheckout();
  const response = await fetch('/api/account/', { cache: 'no-store', headers: attempt ? { 'X-Checkout-Attempt': attempt } : {} });
  if (!response.ok) throw new Error('Account unavailable');
  const data = await response.json();
  if (!('account' in data)) throw new Error('Invalid account response');
  if (attempt && data.account?.checkoutGranted && pendingCheckout() === attempt) rememberCheckout();
  return data;
}
