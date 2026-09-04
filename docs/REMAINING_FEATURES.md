# PEACE NURSERY — What's Left

**Last updated:** 5 September 2026

Everything in `docs/Features_V2.md` Phase 2 is now built. This file is what remains, ordered by what I'd actually do next, with the context needed to implement each without rediscovering it.

Read `docs/PROJECT_CONTEXT.md` §3 (conventions) before writing any code here. Several of those rules exist because breaking them took the site down during this build.

---

## Done — so nobody rebuilds it

Location resolution · delivery availability · per-zone Quick assortment with a map editor · per-zone delivery promises · inventory reservation · SEO (sitemap, robots, JSON-LD) · customer segments · rate limiting · transactional email · in-app notifications · web push · support tickets and chat · customer image uploads · `BUY_X_GET_Y`/`FREE_ITEM`/`BUNDLE_PRICE` · wishlist price-drop and back-in-stock alerts · Places autocomplete · manual delivery assignment · admin coupons/stock/locations pages · full admin authorisation.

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
- Statuses already enumerated in `lib/constants.ts` as `FULFILMENT_STATUSES.STANDARD` / `.QUICK`
- Customer-facing timeline: `components/customer/order-status-timeline.tsx` exists and currently renders order status; extend it to walk fulfilments

**Remember:**
- Migration must be additive; existing orders have no fulfilments and must still render
- The existing `assignDelivery` free-text fields belong on the *fulfilment*, not the order, once this lands — plan the move
- Don't notify per fulfilment for a single-fulfilment order; customers read that as duplicate spam

**Effort:** medium-large.

---

## 3. Mobile OTP / email authentication

**Why:** Google-only is a real conversion tax in India, and `docs/Features_V1.md` §1 lists mobile OTP as MVP. There is also no guest checkout — cart and orders both require a session.

**How:** NextAuth v5 supports a Credentials provider and an Email provider. For OTP, add a `PhoneVerification` model (phone, code hash, expiry, attempts) and an SMS sender behind a driver like `lib/email.ts` uses, so it logs without credentials.

**Remember:**
- `lib/auth.ts` has an `authorized` callback doing the admin gate — adding providers must not weaken it
- Rate-limit OTP requests hard (`lib/rate-limit.ts`, keyed by phone **and** IP); this is the single most abused endpoint in Indian ecommerce
- Never log the OTP in production, even at warn level
- Guest checkout is a bigger change than it sounds — `Cart`, `Order`, wishlist and notifications all key off `userId`

**Effort:** medium.

---

## 4. Resolve the dual coupon systems

**Why:** legacy `Coupon` and rule-engine `CouponCode` both exist. `/admin/coupons` manages one, `/admin/rules` the other, and a banner explains the split. It's a live trap for whoever operates this.

**How:** migrate legacy rows into `CommerceRule` + `CouponCode`, point `validateCoupon` at the rule engine only, drop the legacy path. `lib/commerce/coupon.ts` already has both code paths side by side — read `validateLegacyCoupon` for exactly what needs translating.

**Remember:** `Order.couponId` references the legacy model. Historical orders must keep resolving after the migration.

**Effort:** small-medium.

---

## 5. Smaller, genuinely useful

- **Review moderation surfaces photos.** `/admin/reviews` doesn't show the images customers now upload. `PrivateImageGallery` is ready to drop in — see how `/admin/returns` does it.
- **Chat attachments.** The `support/` upload folder and `SupportMessage.images` both exist; the chat widget doesn't offer an attach button yet.
- **Analytics depth.** `/admin/analytics` covers revenue/orders/products. No coupon performance, no search analytics (the `SearchQuery` model is being written to and never read), no delivery SLA.
- **`nearestZone` tie-break** picks arbitrarily when no candidate zone has coordinates. Harmless with one city.
- **Negative geocode cache** is in-process; a deploy re-attempts every previously-failed pincode.

---

## 6. Phase 3 — not started, business-need driven

Services marketplace · loyalty/Peace Points · My Plants · AI personalisation · community/UGC · gift cards · bundles as products · two-person approval for high-risk rules · payment-method promotions.

Each is specced in `docs/Features_V2.md`. None is blocking.

---

## Before any of it: get an independent review

Roughly the last 25 commits were written and verified by the same agent, with no second opinion. They include the payment capture path, inventory reservation, coupon redemption races, and the entire admin authorisation model.

The audit that produced most of this work found **19 defects in the pre-existing build** — free delivery applying to every cart, an unauthenticated admin panel, four IDOR bugs, stock counts that never moved. That codebase looked fine too.

A review pass over `lib/commerce/`, `lib/actions/payments.ts`, `lib/actions/orders.ts` and `lib/auth-guard.ts` is the highest-value thing to do before real customers arrive.
