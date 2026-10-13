# PEACE NURSERY — What's Left

**Last updated:** 7 September 2026

Everything in `docs/Features_V2.md` Phase 2 is now built, and the frontend redesign (§1) is finished. This file is what remains, ordered by what I would actually do next, with the context needed to implement each without rediscovering it.

**The single highest-value action is not code:** run `bunx tsx scripts/grant-admin.ts <email> SUPER_ADMIN` after signing in once. Zero role assignments exist, so `/admin` has never been opened by a human and none of the admin work has been seen rendered.

Read `docs/PROJECT_CONTEXT.md` §3 (conventions) before writing any code here. Several of those rules exist because breaking them took the site down during this build.

Ideas deliberately **not** on the plan live in `docs/FUTURE_FEATURES.md`. Check there before starting anything that isn't listed below — several plausible-sounding features were considered and dropped on purpose.

---

## Settled — do not reopen

Decided 5 September 2026, so nobody re-proposes them:

- **Auth is Supabase.** Reversed 13 October 2026 (was "Google-only"): email or mobile with a one-time code, email or mobile with a password, and Google. One `auth()` in `lib/auth.ts`; see `docs/PROJECT_CONTEXT.md`.
- **One coupon system.** The legacy `Coupon` model is gone. Coupons are a `COUPON_RULE` plus a `CouponCode`, managed at `/admin/rules`.
- **No rider flow.** Status plus delivery-person name and phone is the whole delivery experience.
- **Payment-method promotions, AI personalisation, community/UGC and the services marketplace are dropped.** Not deferred — dropped. Reasons and revisit conditions in `docs/FUTURE_FEATURES.md`.

---

## Done — so nobody rebuilds it

Location resolution · delivery availability · per-zone Quick assortment with a map editor · per-zone delivery promises · inventory reservation · SEO (sitemap, robots, JSON-LD) · customer segments · rate limiting · transactional email · in-app notifications · web push · support tickets and chat · customer image uploads · `BUY_X_GET_Y`/`FREE_ITEM`/`BUNDLE_PRICE` · wishlist price-drop and back-in-stock alerts · Places autocomplete · manual delivery assignment · admin stock/locations pages · full admin authorisation.

---

## 1. Frontend redesign — done

**Completed 6–7 September 2026.** Both surfaces, in slices, on branches
merged locally into `main` (nothing pushed).

**Customer:** theme foundation (variable Fraunces with its optical/SOFT/WONK
axes, a responsive type scale, the arch shape language), shell, homepage,
shop and PDP, cart and checkout, account, and the empty/error/loading states
that did not exist. **Admin:** one status vocabulary, one page shell, the
palette sweep, an `h1` on every page, and the same three boundaries.

The design signature is the logo unpacked: a marigold sun rising behind an
arch. It is also the answer to a constraint — the catalogue had no
photography, so every image well had to read as deliberate while empty.

**Defects found and fixed on the way** — none of them were in the brief, and
they are recorded here so nobody rediscovers them:

- The seed created three collections and never linked any products to them,
  and Quick-enabled seven products against a Quick-enabled zone without
  writing a single `ProductQuickZone` row — so Quick was switched on
  everywhere and available nowhere.
- The public shop listed `DRAFT` and `ARCHIVED` products: no status filter.
- `SearchCommand`, `WishlistButton`, `ReviewForm`, `BuyAgain`,
  `OrderStatusDropdown`, `AddCategoryDialog`, `DeleteCategoryButton` and
  `MediaUploader` were all complete and rendered by nothing. Most
  consequential: no order could be moved past `PENDING`, and no product image
  could be uploaded at all.
- `next.config.ts` was empty, so `next/image` had no `remotePatterns` entry
  for the R2 host — the first uploaded photograph would have broken every
  product image on the storefront at once.
- Contrast: `--muted-foreground` at 4.33:1 on Cream, the focus outline at
  1.78:1, `--input` at 1.31:1. All measured, all fixed.
- Roughly a dozen icon-only controls had no accessible name.

**What did not get built, and why:** bundles (`BundleComponent` has zero
rows, so there was nothing to show), and anything from
`docs/FUTURE_FEATURES.md`.

**Still open from the redesign:**
- **Photography.** `ProductMedia` is still empty. The blockers are gone —
  the uploader works and image optimisation is configured — so this is now
  just work nobody has done. `docs/Master_Prompt_To_Generate_Assets.md` is
  the system for commissioning it.
- **Structured care attributes.** The PDP shows `wateringIntervalDays`
  because it is the only one the schema holds. Light / Soil / Pet-safe chips
  need real columns; `Product.careGuide` is free prose and must not be
  regex-parsed. Small, additive, worth doing.
- **No transparent white-ink logo asset exists**, so the logo cannot sit
  directly on Forest Pine (Guide §28). The footer puts it on a cream arch
  instead. A reverse asset would remove that workaround.
- **A soft 404**: an unknown product slug renders the not-found page with a
  200. Documented Next 16 behaviour for streamed responses, mitigated by the
  `noindex` Next injects. A true 404 means checking the slug in `proxy.ts`.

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

All five items previously listed here were done on 5 September 2026: review-moderation photos, chat attachments, analytics depth (coupon performance, search, delivery SLA), and the `nearestZone` tie-break.

**Done 7 September 2026:**

- **Audit logging now covers what it was missing** — product create/update/
  status-change/delete, variant price changes with both figures, category
  create/update/delete, refund decisions on return requests, and stock
  adjustments with their reason. There is no user-suspension action in the
  codebase, so there was nothing there to log.
- **Per-permission admin gating is live.** `requirePermission(resource,
  action)` replaces `requireAdmin()` on 72 of the 74 guarded actions, and
  `prisma/seed.ts` maps each role to what its name says it does — 133
  mappings across 13 roles, with `order:refund` reaching only SUPER_ADMIN,
  ADMIN and FINANCE_MANAGER. Pages that must degrade rather than throw use
  the non-throwing `can()`. **The policy is a first draft derived from role
  names; it deserves a human read-through.**
- **Six more unwired features got their UI**: product image upload, category
  editing, support-ticket assignment, customer profile editing, customer
  return history, storefront content blocks, and recently-viewed (which
  needed both a writer and a `?slugs=` parameter on `/api/search`).

What remains:

- **Negative geocode cache is in-process** — a deploy re-attempts every previously-failed pincode. Left as-is deliberately: it is a documented cost guard with a 24h TTL and a sweep, not a correctness boundary, and persisting it would add a table for no gain while the Maps key is invalid and every lookup fails anyway.
- **`quoteGiftCard`, `getProductReviews`, `getLowStockItems` and
  `getLowStockCount` have no callers** — each duplicates something already
  in use (`checkGiftCard`, the reviews included by `getProductBySlug`, the
  dashboard's own raw count). Harmless, but they are dead code and should
  either be adopted or removed.

---

## 4. Phase 3

**Built 5 September 2026:** My Plants and plant-care reminders · loyalty/Peace Points · two-person approval for high-risk rules · gift cards · bundles as products.

**Dropped:** payment-method promotions, AI personalisation, community/UGC and the services marketplace are no longer on the plan. Each is written up in `docs/FUTURE_FEATURES.md` with the reason and what would have to change to revisit it. Don't rebuild them from `docs/Features_V2.md` §107, which predates that decision.

Phase 3 is finished. Nothing here is outstanding.

---

## Before any of it: get an independent review

Roughly the last 25 commits were written and verified by the same agent, with no second opinion. They include the payment capture path, inventory reservation, coupon redemption races, and the entire admin authorisation model.

The audit that produced most of this work found **19 defects in the pre-existing build** — free delivery applying to every cart, an unauthenticated admin panel, four IDOR bugs, stock counts that never moved. That codebase looked fine too.

A review pass over `lib/commerce/`, `lib/actions/payments.ts`, `lib/actions/orders.ts` and `lib/auth-guard.ts` is the highest-value thing to do before real customers arrive.
