# PEACE NURSERY — What's Left

**Last updated:** 5 September 2026

Everything in `docs/Features_V2.md` Phase 2 is now built. This file is what remains, ordered by what I'd actually do next, with the context needed to implement each without rediscovering it.

Read `docs/PROJECT_CONTEXT.md` §3 (conventions) before writing any code here. Several of those rules exist because breaking them took the site down during this build.

---

## Settled — do not reopen

Decided 5 September 2026, so nobody re-proposes them:

- **Auth is Google-only.** Mobile OTP and email sign-in are out of scope, not deferred.
- **One coupon system.** The legacy `Coupon` model is gone. Coupons are a `COUPON_RULE` plus a `CouponCode`, managed at `/admin/rules`.
- **No rider flow.** Status plus delivery-person name and phone is the whole delivery experience.

---

## Done — so nobody rebuilds it

Location resolution · delivery availability · per-zone Quick assortment with a map editor · per-zone delivery promises · inventory reservation · SEO (sitemap, robots, JSON-LD) · customer segments · rate limiting · transactional email · in-app notifications · web push · support tickets and chat · customer image uploads · `BUY_X_GET_Y`/`FREE_ITEM`/`BUNDLE_PRICE` · wishlist price-drop and back-in-stock alerts · Places autocomplete · manual delivery assignment · admin stock/locations pages · full admin authorisation.

---

## 1. Frontend redesign — the big one

**Why it matters:** the homepage is still `hero → category grid → product grid`, which `docs/Design_System_Guide.md` §11 explicitly rules out ("It should feel like a lifestyle destination"). Nothing about the current UI distinguishes it from any generic store — the guide's own final test (#11: "could this be mistaken for Blinkit/Zepto/Amazon?") currently fails.

**What exists to build on:**
- Brand tokens already in `app/globals.css` (`bg-pn-cream`, `bg-pn-marigold`, `font-display`, `pn-container`)
- Fraunces + Plus Jakarta Sans already loaded in `app/layout.tsx`
- `ProductCard`, `PriceDisplay`, `DeliveryPromise`, `LocationPicker` are all reusable as-is

**Key things to remember:**
- The guide's colour budget is 60–70% cream/ivory, 15–25% green, 5–10% sage, 3–5% marigold. The current build is nowhere near this — it's mostly white.
- Fraunces for H1–H3 and editorial only. Never for body, tables, forms or admin.
- Product imagery should dominate cards; don't add colour to compete with it.
- `docs/Design_System_Guide.md` §11 lists a possible section order (shop by vibe, shop by space, quick commerce, bundles, services, inspiration). Validate against real business need — don't build all 16.
- **Do not break the JSON-LD or Open Graph tags** on the PDP while restyling. The structured-data price must keep matching the rendered price.
- Mobile is the primary experience: 44px targets, sticky add-to-cart, one-thumb nav.

**Effort:** large. This is its own multi-slice project.

---

## 2. Order fulfilment and shipments

**Why:** `Order.status` plus a free-text delivery assignee is all there is. "Where is my order" is unanswerable beyond a status word. `docs/Features_V2.md` §52 specifies `Order → Fulfilment → Shipment`.

**How to implement:**
- New models: `Fulfilment` (orderId, type STANDARD|QUICK, locationId, status) and `Shipment` (fulfilmentId, courier, trackingNumber, trackingUrl, dispatchedAt, deliveredAt)
- `OrderItem` already carries `fulfilmentLocationId` from the reservation work — that's your grouping key for splitting an order into fulfilments
- Statuses live in `lib/constants.ts` as `ORDER_STATUSES` / `ORDER_PROGRESS_ORDER`, one vocabulary shared by both modes with per-mode wording in `ORDER_STEP_LABELS`. The old aspirational `FULFILMENT_STATUSES` constant was deleted on 5 September 2026 — it had no callers and contradicted the vocabulary the app actually writes.
- Customer-facing timeline: `components/customer/order-status-timeline.tsx` exists and currently renders order status; extend it to walk fulfilments

**Remember:**
- Migration must be additive; existing orders have no fulfilments and must still render
- The existing `assignDelivery` free-text fields belong on the *fulfilment*, not the order, once this lands — plan the move
- Don't notify per fulfilment for a single-fulfilment order; customers read that as duplicate spam
- **Scope decision (5 September 2026):** no rider accounts, no rider app, no live tracking. The customer gets a status and the name and phone of whoever is delivering — which the free-text assignee already provides. Build the status timeline, stop there.

**Effort:** medium-large.

---

## 3. Smaller, genuinely useful

All five items previously listed here were done on 5 September 2026: review-moderation photos, chat attachments, analytics depth (coupon performance, search, delivery SLA), and the `nearestZone` tie-break. What remains:

- **Audit logging is partial.** `createAuditLog` had no callers at all; it is now called from `updateOrderStatus` and `assignDelivery`, so `/admin/audit` shows real rows. Catalogue, pricing, refund and user-suspension actions still write nothing.
- **Negative geocode cache is in-process** — a deploy re-attempts every previously-failed pincode. Left as-is deliberately: it is a documented cost guard with a 24h TTL and a sweep, not a correctness boundary, and persisting it would add a table for no gain while the Maps key is invalid and every lookup fails anyway.
- **Per-permission admin gating.** `requireAdmin()` is a coarse "is this person staff" check. The `Permission` rows (`product:create`, `inventory:adjust`, …) are seeded and mapped to SUPER_ADMIN but no action reads them, so a CONTENT_MANAGER can reach every admin action.

---

## 4. Phase 3

**Built 5 September 2026:** My Plants and plant-care reminders · loyalty/Peace Points · two-person approval for high-risk rules · gift cards · bundles as products.

**Not built, deliberately:**
- **AI personalisation** and **community/UGC** — both need behaviour and an audience the database does not have. A recommender trained on no orders and a feed with no posts are worse than shipping neither.
- **Services marketplace** — providers, scheduling, availability and payouts. A second business, not a feature of this one.
- **Payment-method promotions** — blocked on a product decision, not on effort. See below.

### Payment-method promotions — needs a decision first

The rule engine can express "5% off on UPI" trivially. The problem is ordering: `calculateCheckout()` computes the total before the customer reaches Razorpay, and the payment method is only known after. Two ways out, and they are different products:

1. **Ask for the method up front** in our own UI and pass it into the rule context. Accurate discount shown before payment, but it changes the checkout flow and the customer can pick UPI, get the discount, then pay by card unless we re-verify and re-price after the fact.
2. **Pay it back as Peace Points** after the payment method is known. No change to checkout or to `calculateCheckout()`, and the loyalty ledger already exists — but it is cashback, not a discount, and reads differently to a customer comparing prices.

The owner should pick. Until then this stays unbuilt rather than guessed at.

---

## Before any of it: get an independent review

Roughly the last 25 commits were written and verified by the same agent, with no second opinion. They include the payment capture path, inventory reservation, coupon redemption races, and the entire admin authorisation model.

The audit that produced most of this work found **19 defects in the pre-existing build** — free delivery applying to every cart, an unauthenticated admin panel, four IDOR bugs, stock counts that never moved. That codebase looked fine too.

A review pass over `lib/commerce/`, `lib/actions/payments.ts`, `lib/actions/orders.ts` and `lib/auth-guard.ts` is the highest-value thing to do before real customers arrive.
