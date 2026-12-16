# MOSS provider recovery, pricing, and conversion plan

Date: 2026-12-15

## Implementation update on 2026-12-16

- One direct official SFT request returned HTTP 200 and one 512×512 result. Returned usage reported one image. At the published rate the expected cost is ¥0.20. The provider billing ledger has not been inspected.
- The model-list endpoint returned HTTP 200 without listing Base/SFT. The successful direct request confirms generation access for this key despite that discrepancy.
- Anonymous previews use 1024×1024 on the official path. The provider charges both sizes at the same tier.
- Free generation dispatches are limited to 20 per UTC day, including retries. Restoring a user credit does not restore this dispatch budget. Purchased credits bypass the free budget. Paid credits retain the existing balance and cooldown checks.
- Registration still grants three one-time credits. Anonymous access still grants one successful image per IP per UTC day, with three maximum attempts.
- A persisted claim prevents duplicate Queue messages from resubmitting a paid request. Confirmed 429 responses can release the claim for bounded retry. Network uncertainty stays pending for reconciliation.
- Successful provider URLs are retained in private state for 30 days so archival can be retried without another generation request.
- HTTP 410 fal results enter `provider_deprecated_review` without automatic credit changes. Fair polling excludes these tasks.
- An admin-only, read-only review export is available at `/api/analytics/summary/?review=legacy`. It includes task references, reservation debit/restoration, generation status, and archive presence. Live R2 and provider delivery evidence still need checking before any old-task compensation.
- Studio purchase requests now use the backend plan value `pack`.
- Prompt length is limited to 4,000 before reservation. Missing Queue bindings are rejected before reservation.
- New generation and Checkout switches remain false in the deployment configuration. These local changes have not been published.

Verification is limited to one real provider request, the existing automated suite with one additional dispatch/budget integration case, TypeScript, and a production build. Visual quality, Chinese spelling, layout fidelity, and the complete production Queue-to-R2 path remain to be accepted.

## Decision

- Keep new generations and new Checkout sessions paused until the official API passes the controlled acceptance suite.
- Preserve sign-in, generation history, downloads, account export/deletion, refunds, webhooks, and Stripe Billing Portal access.
- Use the official `moss-image-sft-1.0` endpoint behind the existing asynchronous job-token UX. The official endpoint is synchronous and must run in a Cloudflare Queue consumer, not in the browser request.
- Keep the current retail prices for the first release on the official provider. Availability and trust are the current bottlenecks; there is not enough paid conversion data to justify a price change.

## Provider acceptance gate

Do not set `ACCEPT_NEW_GENERATIONS=true` or `ACCEPT_NEW_CHECKOUTS=true` until all checks pass:

1. Create the production queue and dead-letter queue, and add `MOSS_API_KEY` as a Worker secret.
2. Run at least one successful output for text, Chinese/English text, and layout JSON.
3. Confirm no visible watermark, exact 1-credit settlement, R2 archival, private history access, and image deletion.
4. Confirm deterministic failures restore the credit exactly once.
5. Confirm a network timeout is marked uncertain and is never automatically resubmitted.
6. Confirm 429 responses retry with backoff and do not duplicate completed outputs.
7. Reconcile the legacy fal task inventory separately. Do not bulk refund or resubmit it.

## Cost comparison

All current hosted canvases are at or below 1,048,576 pixels, so they use the official low-resolution tier.

| Provider | Approximate cost per image | 30 images | 80 images | 800 images |
|---|---:|---:|---:|---:|
| fal legacy endpoint | $0.0500 | $1.50 | $4.00 | $40.00 |
| Official MOSS API | ¥0.20, about $0.0299 | $0.90 | $2.39 | $23.89 |

Approximate conversion uses USD 1 = CNY 6.6986 on 2026-12-15. It excludes Stripe fees, tax, free trials, storage, retries, and support. Prompt enhancement is disabled for the first official-provider release; enabling it adds ¥0.05 per request and can rewrite quoted text.

## Current retail pricing

| Plan | Retail price | Images | Retail per image | Provider-only gross margin on official API |
|---|---:|---:|---:|---:|
| Credit pack | $9.99 | 30 | $0.333 | about 91.0% |
| Monthly | $14.99 | 80 | $0.187 | about 84.1% |
| Annual | $119 | 800 | $0.149 | about 79.9% |

Recommendation: keep all three prices unchanged. Re-evaluate only after at least 20 completed Checkout sessions or 30 days of stable paid traffic. Budget internally using the undiscounted official price and include payment/free-trial overhead before changing plan sizes.

## Conversion sequence after recovery

### Stage 1: prove the distinctive result

- Primary hero CTA: **Generate a bilingual poster free**.
- Secondary CTA: **Build with JSON layout**.
- Keep the anonymous preview prefilled with a visible Chinese/English text example.
- Put the proof next to the CTA: official MOSS SFT, no visible watermark, confirmed failures restore credits.

### Stage 2: turn a successful output into the next action

- After first success: **Make your own version** and **Try another layout**.
- After verification: show the six existing Quick Start cards.
- When starter credits reach zero: lead with the non-expiring pack, then show subscriptions.

### Stage 3: make pricing scenario-led

- Pack CTA: **Get 30 project credits**.
- Monthly CTA: **Create every month**.
- Annual CTA: **Plan a year of production**.
- Do not use urgency, countdowns, or unverified speed/accuracy claims.

## Best-fit use cases

1. Bilingual café and restaurant menu concepts.
2. Event posters, flyers, and social announcements with visible text.
3. Product-label and packaging concepts that need English or Chinese wording.
4. Store signs, price boards, and promotional cards.
5. Quote cards and simple infographics.
6. Layout-controlled compositions built from JSON regions.

Product boundary: outputs are visual concepts and must be proofread before publication or printing. The hosted product is not an image editor, inpainting tool, structured menu/QR ordering system, or guarantee of exact typography.
