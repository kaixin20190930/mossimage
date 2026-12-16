# PrintableMenu measurement

This release adds measurement only. A successful HTML GET to the MossImage homepage with `utm_source=printablemenu` records one landing request and issues a signed, Secure, HttpOnly, SameSite=Lax first-party cookie. Its seven-day window starts on the first tagged landing and does not slide on reload. Repeated landings retain the same browser identifier. Counts are requests and distinct cookie identifiers, not people or confirmed PrintableMenu button clicks.

Eligible Studio submissions retain the referral hash on the existing generation intent. Only the imported daily-specials workflow is counted as a poster. Task results come from the server intent, independent of client polling, so closing the page cannot erase a successful generation. Retries with the same intent do not add a task. Authentication, quota or input rejections before reservation are excluded from eligible submissions. Report submitted, accepted, completed, confirmed failed/refunded and unresolved separately. The primary fraction is completed / eligible submissions, with unresolved shown.

Checkout reads the same signed cookie after login and puts source plus a pseudonymous referral hash into Stripe session metadata. Signed `checkout.session.completed` or `checkout.session.async_payment_succeeded` with `payment_status=paid` records an initial paid Checkout order, deduplicated by session ID. The success-page event is not used as revenue. Checkout creation is counted separately. Payments are grouped by currency in minor units. Refund notifications update cumulative refunded amounts idempotently; gross, refunded and net amounts stay separate. Subscription renewals are outside this first-Checkout conversion metric.

The existing protected `/api/analytics/summary/` and admin page expose `printableMenu`. Optional `from` and `to` ISO timestamps select a precise window for this section, up to 90 days. Events/tasks are selected by activity time; this is a seven-day referral attribution report, not a closed signup cohort. Daily snapshots and unrelated analytics retain their existing definitions.

For the observation week use `from=2026-12-17T00:00:00+08:00` and `to=2026-12-24T00:00:00+08:00` (URL-encode the plus sign). Today’s deliberate acceptance traffic is outside this window. Data is retained for 90 days. Existing traffic and the previous poster cannot be retroactively assigned this new source.

Cookie deletion, blocked cookies and switching browsers/devices break this browser-level attribution. No identity matching or cross-site login synchronization has been introduced. The first release reads source from the tagged landing URL, which can be copied; it is attribution evidence rather than proof of a genuine click on PrintableMenu.

Validation covers landing persistence, stable/expired/tampered cookies, task source propagation, three terminal states, exclusion of generic generation, Checkout metadata, valid and invalid webhook signatures, unpaid sessions, duplicate and delayed-success delivery, partial-refund replay, and one-time credit granting. Network calls are mocked in this targeted integration test. There is no new real image generation or real charge.

## Release and remaining production check

- Source `57a3f1e`, production Worker `173f2015-2262-4a8e-9eea-cae0cffde50b`.
- Targeted integration tests passed (26 assertions/subtests reported by the runner), TypeScript and production build passed.
- On December 16 at approximately 23:07 Asia/Shanghai, the real administrator report showed one deliberate landing and one referred browser, with zero new attributed tasks and payments. A supplementary HTML request confirmed that the signed HttpOnly cookie is issued and the landing response is private/no-store. These tests are outside the December 17–23 window.
- The December 24 10:00 one-time review was updated to use the exact server `printableMenu` reporting window. It must not infer revenue from the client success-page event.
- Production Stripe event subscription still requires a read-only check in the product-owning Stripe account. Local API credentials are test mode, and the CLI default account is a different product account, as already noted in STRIPE_AND_EMAIL_SETUP.md. No production key or webhook configuration was changed. Browser login reached a Google passkey verification step.
- Before declaring production payment collection fully accepted, confirm the enabled destination is `https://mossimage.run/api/stripe/webhook/` and receives `checkout.session.completed`, `checkout.session.async_payment_succeeded`, and `charge.refunded`. Do not create another endpoint, reveal/rotate credentials, generate a new image or perform a real charge for this check.

## Production subscription confirmed

The pending subscription check above is resolved. In the live MossImage account `acct_1UTBppPWs6WruTx0`, destination `we_1UTYxDPWs6WruTx08GMJ04wY` was enabled at the correct production URL. Its original six subscriptions were charge.dispute.created, charge.refunded, checkout.session.completed, customer.subscription.deleted, customer.subscription.updated and invoice.paid.

With explicit user authorization, only `checkout.session.async_payment_succeeded` was added. Save completed and the destination detail page showed all seven subscriptions. URL, name, description, event source, snapshot payload type and API version `2026-09-30.endive` were preserved. The signing secret was neither revealed nor rotated. No real payment, synthetic Stripe delivery, image generation, product-code change or deployment was performed during this subscription update.

Continue the existing December 17–23 observation and December 24 10:00 review. This confirms saved subscription configuration; production delivery remains to be observed when genuine payment events occur.
