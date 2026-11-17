# PEACE NURSERY — Project Context & Handoff

> **Direction change, 15 October 2026.** The owner's PRD (`docs/PRD.md`)
> replaces the dual-mode Standard + Quick design with an outlet network:
> platform products (owner's catalogue and per-city prices, routed to any
> outlet) beside outlet products (outlet-run, seller shown), outlet and rider
> panels, partner wallets paid offline on request. Plan,
> schema and the defaults chosen for the PRD's open decisions:
> `docs/MARKETPLACE_PLAN.md`. Phase 1 (foundation) landed 17 October 2026;
> this file describes the code as it is after it.

**Last updated:** 17 October 2026 (Phase 2: outlet panel, approvals, store pages)
**Branch:** `feat/outlet-panel` (off `main`; nothing pushed yet)
**Health:** `tsc --noEmit` clean · `bun run lint` **0 errors**, 5 warnings

---

## 1. What this is

A plant commerce platform from Hazaribagh, Jharkhand.

- **Code today (Phase 1):** outlets (own + partner) with delivery areas;
  own outlets can ship by courier. A pincode decides what the customer sees:
  nearby outlets' products, platform products they or a courier can send, at
  that city's price. Outlet products are reviewed before they go live. Admin
  manages outlets, markets and city prices.
- **Outlet panel (Phase 2):** nurseries apply at `/outlet/apply`, run their
  panel at `/outlet/[slug]`, and the platform decides what they submit at
  `/admin/approvals`. Partner store pages live at `/store/[slug]`.
- **Orders and delivery (Phases 3–4):** the router splits a cart into one
  delivery per outlet; outlets accept or reject at `/outlet/[slug]/orders`;
  riders deliver from `/rider` with the customer's OTP and collect COD.
- **Partner money (Phase 5, reworked 18 Nov 2026):** every online payment
  lands in Peace Nursery's Razorpay account. Each partner has a wallet
  (`OutletLedgerEntry`, `lib/settlement.ts`). A delivered order books
  itemised, explained lines: sale, supply, fee, commission, GST on it, TCS,
  TDS, gateway fee (online only), shop coupon, a ₹0 note when Peace
  Nursery's coupon or points paid a discount, and cash the rider kept. Lines
  become withdrawable when the return window closes. The partner requests a
  withdrawal (`WithdrawalRequest`, owners/managers,
  `outlet_earnings:withdraw`), and finance pays it **offline** (cash, bank
  transfer or UPI) and records it in `/admin/finance`: a WITHDRAWAL debit
  plus an audit entry. Razorpay Route is no longer used, and old
  EARNING/TRANSFER rows still count.
- **Shop coupons:** partners create codes at `/outlet/[slug]/coupons`
  (`outlet_coupon:manage`). A shop coupon is a COUPON_RULE with
  `ownerOutletId`; it applies only to that shop's own products
  (`lib/commerce/coupon.ts`), is split per line into
  `OrderItem.outletDiscount`, and comes off the shop's wallet as
  SHOP_COUPON. Commission and taxes are charged on the discounted price.
- **COD paid online at the door:** the rider picks Cash or Online. Online
  shows a single-use Razorpay UPI QR (`createCodQr`), with a texted payment
  link as backup, and only one of them is open at a time. Delivery completes
  only once Razorpay reports the money, and "cash" is refused once it was
  paid online.
- **After-sale (Phase 6):** self-cancel until packing, complaints with
  photos decided at `/admin/returns` (replace / refund / partial / reject,
  partner charge-back), outlet quality score and auto-suspension, SMS via
  MSG91.
- **Reports and SEO (Phase 7):** ops dashboard at `/admin`, finance report
  filters, `/delivery/[city]` pages for served cities only, sitemap with
  stores and cities, shop "Sold by", funnel events at `/admin/analytics`.
- **All plan phases built.** Before real customers: the independent review
  in `docs/MARKETPLACE_PLAN.md` §12 and the owner tasks in §14.

---

## 2. Stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | Next.js 16.3.4 (App Router) | **Differs from training data** — read `node_modules/next/dist/docs/` |
| Language | TypeScript 5 · React 19.2.8 | |
| UI | shadcn/ui (base-nova) + Tailwind v4 | |
| DB | Supabase Postgres + Prisma 7.10 | client at `generated/prisma`, adapter-pg; transaction pooler at runtime, session pooler (`DIRECT_URL`) for migrations |
| Auth | Supabase Auth | email/phone OTP, email/phone + password, Google. `lib/auth.ts` |
| Payments | Razorpay | |
| Storage | Supabase Storage | bucket `catalogue` (public) + `customer-media` (private) |
| Email | Resend + React Email | |
| Maps | Google Geocoding + Places | Distance Matrix **removed** |
| Geo | Uber H3 (`h3-js`), res 8 | outlet delivery-area coverage |
| Admin map | Leaflet + OpenStreetMap | no API key needed |
| Realtime | Supabase Realtime (Broadcast) | support-chat nudges only, `lib/realtime.ts` |
| Push | Standard Web Push (VAPID, `web-push`) | no vendor; `lib/push.ts`, `public/sw.js` |
| Runtime | Bun 1.3.13 | `bun --bun run prisma <cmd>` |

**Scale today:** 63 pages · 34 server-action modules · 153 components · 9 API routes · 55 Prisma models · 2 migrations (`init`, squashed 17 October 2026, then `outlet_panel`).

---

## 3. Non-obvious conventions

These have each caused a real bug. Treat them as rules.

- **There is now a smoke suite.** `bun test scripts/smoke` — 720+ checks over every
  route, API handler and server action, run against a live `next dev`. It replaces the
  former "no automated tests" standing instruction, which was lifted on 12 Sep 2026.
  Still verify with `tsc --noEmit` and `bun run lint`; the suite runs both itself in
  its `10-static` tier. Harness and conventions: `scripts/harness/README.md`.
  It needs the dev server up, writes `pntest_`-namespaced rows to the dev database,
  and cleans them up in `99-teardown`.
- **Prisma client** is `@/generated/prisma/client`, never `@prisma/client`. Instance from `@/lib/prisma`.
- **`Button` uses a custom `asChild`** (`lib/slot.tsx`). Dialog, DropdownMenu, Sidebar, Select, Popover use base-ui's **`render`** prop. Mixing these is the most common build break here.
- **`Select`'s `onValueChange` returns `string | null`** — always guard.
- **`export const dynamic = "force-dynamic"`** first line of any server page touching the DB.
- **`params`/`searchParams` are Promises** — always `await`.
- **A `"use server"` file may only export async functions.** Exporting a const from one 500s every page that imports it. Constants live in `lib/constants.ts`.
- **Never import a Prisma-touching module into a client component.** `lib/delivery-availability.ts`, `lib/location.ts` etc. are server-only; shared pure helpers go in `lib/constants.ts`.
- **Money:** paise (integer) in the engine, `Decimal` in the DB, rupees at UI boundaries — **exactly one conversion per crossing**. Rule *condition* values are paise; rule *action* values are rupees.
- **Never convey state by colour alone** — pair with an icon and text.
- **`setState` in an effect body** trips the React Compiler lint. Use `useSyncExternalStore` for capability checks, or move the call into an event handler.
- Every admin action calls **`requirePermission(resource, action)`** naming the permission it needs (`lib/auth-guard.ts`), not the coarse `requireAdmin()`. Two deliberate exceptions, both commented in place: `createAuditLog` and the staff probe inside `getTicket`. Pages that must degrade rather than throw use the non-throwing `can()`. Every customer action scopes by session user id **in the WHERE clause**, not fetch-then-compare.
- **Outlet actions take the outlet's slug first and call `requireOutlet(slug, resource, action)`** (`lib/outlet-guard.ts`), which resolves it through the caller's own membership. Every other id is then queried together with that outlet's id (`findFirst({ where: { id, ownerOutletId } })`) — never fetched alone. Outlet permissions are `outlet_*` resources and never count platform-wide. Outlet writes audit through `recordAudit` (`lib/audit.ts`), not the admin-gated `createAuditLog`.
- **Role → permission mappings live in `prisma/seed.ts`.** A staff member with no matching mapping is refused, by design — if someone cannot do their job the fix is a `RolePermission` row, not a weaker guard.
- **`User.id` is the Supabase `auth.users.id`.** `auth()` creates the Postgres row (no role — customers need none) on first sign-in. Never create a `User` without a matching Supabase user — outside the test harness, nothing should.
- **Data never goes through supabase-js / PostgREST.** Supabase is used for auth, storage and realtime; every query is Prisma. The Data API grants nothing on our tables — keep it that way (or turn it off).
- **After any `prisma generate`, restart `next dev`.** `lib/prisma.ts` caches the client on `globalThis` across hot reloads, so a running server keeps the old generated client and fails on new or dropped columns until restarted.
- **Migrations touching Supabase-only schemas (`auth`, `realtime`, `storage`) must be guarded** with `to_regclass(...) IS NOT NULL`: Prisma's shadow database is plain Postgres and `migrate dev` replays every migration there. See `*_support_realtime`.
- **Catalogue images must be public URLs.** `next.config.ts` derives `images.remotePatterns` from `NEXT_PUBLIC_SUPABASE_URL` (public `catalogue` bucket only); without a matching entry every `next/image` on the storefront answers 400. Admin-entered CMS image URLs use a plain `<img>` for that reason.

---

## 4. Architecture worth knowing

### Commerce rule engine (`lib/commerce/`)
One engine, four rule types: `PRICE_RULE`, `DELIVERY_RULE`, `PROMOTION_RULE`, `COUPON_RULE`.

```
context (user, cart, location, mode, time)
  → loader (status/schedule/mode filter)
  → evaluator (AND/OR/NOT, 15 operators) — fails CLOSED on malformed conditions
  → resolver (priority, specificity, OVERRIDE/STACK/STOP)
  → pricing · promotion · coupon · delivery
  → calculateCheckout()  ← the ONLY place totals are computed
```

`calculateCheckout()` is used by the cart, checkout, order creation and the admin simulator. Do not compute a total anywhere else.

### Location, coverage and the pincode gate
```
pn_location cookie (or user's default address)
  → resolveCoverage (lib/coverage.ts): market by pincode;
    local outlets whose ServiceArea covers it (pincode, H3 cell, radius);
    own courier outlets whose exclusions allow it
  → catalogueWhere (lib/delivery-availability.ts) — the Prisma filter every
    storefront grid passes to getProducts({ available })
  → withMarketPrices (lib/market-prices.ts) — city prices for display
```
`visitorCatalogue()` bundles this for pages. `lib/commerce/location-context.ts` is the engine's resolver (marketId, nearest local outletId). Cart/checkout seed it from the cookie; **order creation seeds it from the shipping address**, which is the authoritative destination. A grid with no pincode shows the courier catalogue at national prices.

### Prices
Platform product: `ProductVariant.price` is national; `MarketPrice` rows override it per city and are append-only (history). Outlet product: `ProductVariant.price` is the outlet's. **Every engine line is built by `toCartItemContexts` (lib/cart-context.ts)** so cart, checkout and order use the same city price. `OrderItem.price` snapshots it.

### Inventory
One `Inventory` row per (outlet, variant); only `listingStatus = APPROVED` is sellable. Each order line carries its candidate outlets (`candidateSources`: its own outlet for an outlet product; local outlets then couriers for a platform product) and reserves at the first that can fill it. Reserve at order creation (inside the same transaction as the order and the coupon redemption), capture on payment, release on failure or cancellation. `Order.inventoryStatus` is the idempotency guard — the client `verifyPayment` and the Razorpay webhook can both fire.

### Media
- **Catalogue** (`products/`, `categories/`, `collections/`, `banners/`) — admin-only upload, **public** URLs. Public on purpose: signed URLs can't be CDN-cached and are useless to crawlers and the Product JSON-LD.
- **Customer** (`reviews/`, `returns/`, `support/`, `avatars/`) — any signed-in user, **private**. Stored as **storage keys, not URLs**; signed on read with a 15-minute TTL via `lib/actions/media.ts`.
- The bucket follows from the key's first folder (`lib/storage.ts`). Both buckets enforce the upload MIME allowlist and 10 MB cap themselves, mirroring `ALLOWED_UPLOAD_CONTENT_TYPES` / `MAX_UPLOAD_BYTES` — change both together.

### Auth (`lib/auth.ts`, `proxy.ts`, `lib/actions/auth.ts`)
```
proxy.ts — refresh Supabase cookies on every request; bounce signed-out /account, /admin -> /auth/login?next=
auth()   — getClaims() (JWT verified locally via JWKS) -> Prisma User (provisioned on first sight) -> { user }
guards   — lib/auth-guard.ts, unchanged: roles and permissions live in Postgres
```
Verification is always a typed 6-digit code; links work as a fallback via `/auth/callback`. Forgotten password = sign in with a code, then `/auth/reset` — one path for email and phone. `User.phone` is the editable contact number (profile form), **not** the sign-in phone; it is only pre-filled at phone signup.

### Support chat realtime
Each customer has one private Broadcast channel, `support:<auth uid>`; an RLS policy on `realtime.messages` admits only its owner. Staff replies and status changes ring it with a data-free `changed` event and the widget refetches through the server actions. Realtime never carries message content.

---

## 5. Decisions taken, and why

| Decision | Reasoning |
|---|---|
| **Distance Matrix removed entirely** | It only fed a computed minute ETA; delivery promises are operational commitments (dates), not routing predictions. Geocoding kept — it turns a pincode into coordinates for H3. |
| **Leaflet + OSM for the admin map** | No key, no billing, no quota; admin-only so no branding cost. Works today, which Google Maps doesn't. |
| **H3 res 8** (~460 m/hex) | Res 7 too coarse for a delivery boundary; res 9 stores ~3,000 cells for precision nobody can act on. |
| **Area coverage: RADIUS, MANUAL or PINCODES** | Hand-drawn coverage refuses radius regeneration rather than being silently overwritten; listed pincodes always match, even without a Maps key. |
| **Delivery fees are OUTLET-scoped DELIVERY_RULEs** (17 Oct 2026) | One fee engine. The nearest local outlet's rule applies; with none, the unscoped courier fee. |
| **Supabase for auth, hosting, storage and realtime; Prisma stays** (13 Oct 2026) | One vendor for the platform pieces, auth that covers email, phone and Google, and RLS-scoped realtime that Firebase could not give us (it couldn't identify NextAuth users). Prisma remains the only query and migration layer. |
| **Postgres is the source of truth for support chat** | Realtime is a doorbell (`changed`), not a data path: authorisation stays in the server actions. |
| **Web Push without a vendor** | The standard Push API + our own VAPID keys does everything FCM did here, with no SDK, no service account and no third-party project. |
| **Coupon rate limiting keyed by user id, not IP** | The path requires a session, and a user id can't be rotated like an IP — an attacker needs a fresh account per bucket. |
| **Cheapest-unit-free for BUY_X_GET_Y** | What shoppers expect, and it can't be gamed by cart ordering. |
| **`.env.example` is tracked** | Placeholders only; `cp .env.example .env` is the documented onboarding path. |

---

## 6. What needs a human, not code

| Action | Consequence until done |
|---|---|
| `bunx tsx scripts/grant-admin.ts <email> SUPER_ADMIN` (after signing in once) | **Nobody can open `/admin`** — no platform memberships exist |
| Supabase dashboard: Auth → URL Configuration (site URL + `/**` redirect for each origin), Phone provider + Send SMS Hook to `/api/auth/sms-hook` (WhatsApp codes, Firebase SMS backup — `docs/DEPLOYMENT.md` "Phone sign-in"), Google provider, `{{ .Token }}` in email templates, custom SMTP = Resend, raise "sign-ups and sign-ins" rate limit on dev (smoke suite) | Google/phone sign-in fail; emails carry no code; Supabase's built-in mailer sends only a few emails an hour |
| Disable Realtime "Allow public access" and the Data API (or keep `public` unexposed) | Defence in depth — neither is relied on today |
| Create the prod Supabase project in **ap-south-1 (Mumbai)**; rotate the dev DB password and secret key (they were shared in a chat) | Dev project is in Singapore |
| Verify peacenursery.in at resend.com/domains; set `EMAIL_FROM` (noreply@) and `EMAIL_REPLY_TO` (support@); ensure Spaceship delivers support@ | Order emails bounce or reply into an empty noreply inbox |
| Two Maps keys — server IP-restricted (Geocoding), browser referrer-restricted (Places) | Current key is **rejected as invalid**. H3 fallback matching and Places autocomplete stay dormant |
| Schedule the reservation cron (`CRON_SECRET`-gated) | Abandoned checkouts hold stock indefinitely |
| Schedule `/api/cron/delivery-deadlines` every 15 min | Unanswered offers and on-hold deliveries only move when someone opens their orders page |
| Schedule `/api/cron/settlements` daily; enable **QR Codes** on the Razorpay account (COD paid online at the door) | Old COD debt never switches COD off; the rider's "Online (scan QR)" fails and only the texted payment link works |
| MSG91: register DLT templates for dispatched / delivered / failed / cancelled; set `MSG91_AUTH_KEY` and `MSG91_TPL_DISPATCHED`, `_DELIVERED`, `_FAILED`, `_CANCELLED` | No SMS goes out; `MessageLog` records each one as DRY_RUN |
| VAPID keys in each environment (`bunx web-push generate-vapid-keys`) | Push logs `[PUSH:dry-run]` and the opt-in button hides |

---

## 7. Known limitations, stated plainly

- **Rate limiting is in-process.** Resets on deploy, doesn't coordinate across instances. Proportionate now; not a security boundary.
- **No guest checkout.** Every order needs an account (any sign-in method).
- **Phone-only accounts get no order emails.** `User.email` is optional; order emails are skipped when it is null. Delivery-day SMS (dispatched, delivered, failed, cancelled) reach them once MSG91 is configured.
- **Riders and COD (Phase 4).** Each order travels as one `Delivery` per outlet (plan §6). A LOCAL delivery is closed only by its assigned rider in `/rider`, with the customer's OTP or a doorstep photo, and the cash on COD; courier deliveries ship with an AWB and the outlet marks them delivered. COD needs the market and every outlet to allow it (≤ ₹3,000, no courier). UPI-at-door links are polled, not webhooked. A partner rider's cash is a ledger debit netted from the outlet's next payout (Phase 5).
- **The admin delivery-area map has never been run by a human** — built and compiling, but it needs a session nobody has yet.
- **Outlet deadlines need the cron.** Offers lapse and holds expire through `/api/cron/delivery-deadlines` (every 15 min from the production server's crontab, see `docs/DEPLOYMENT.md`; Vercel Hobby only allows daily crons, so it is not in `vercel.json`) or whenever an outlet or `/admin/deliveries` opens its orders.
- **No admin screen has ever been rendered by a human.** Same cause: zero role assignments, so `/admin` cannot be opened. The whole admin redesign and the permission model are covered by the type checker, the linter and the production build only. Granting the first admin is the highest-value thing anyone can do here.
- **No product photography exists.** `ProductMedia` has zero rows. Until 7 September 2026 it could not have had any: the uploader was rendered nowhere and `next/image` had no `remotePatterns` entry for the R2 host. Both are fixed, so this is now simply work nobody has done rather than something the software prevents.
- **Roughly the last 25 commits before 6 September had no independent review**, and everything since — the frontend redesign, the admin redesign, and the permission model — was written and self-verified by the same agent. The money and auth paths deserve a second opinion before real customers.
- **The role → permission policy is a first draft.** It was derived from the role names, not from anyone's judgement about who should be able to do what. Worth a read-through before staff exist.
- **Dropped, not pending:** payment-method promotions, AI personalisation, community/UGC and a services marketplace (5 Sep 2026), and Quick commerce (15 Oct 2026). Reasons and revisit conditions: `docs/MARKETPLACE_PLAN.md` §16.
- **Old specs are retired.** `Features_V1/V2`, `Feature_V2_Part_2`, `REMAINING_FEATURES`, `FUTURE_FEATURES` and `REDESIGN_BRIEF` were deleted on 17 Oct 2026 (git history has them). `docs/PRD.md` + `docs/MARKETPLACE_PLAN.md` replace them; still-open items from them are in the plan's §17.

---

## 8. Running it

```bash
bun install
cp .env.example .env          # fill in values (Supabase project + buckets first)
bun --bun run prisma migrate deploy
bun --bun run prisma db seed
bun dev                        # http://localhost:3000
```

Note: Next 16 refuses a second dev server for the same directory. If one is already running, use it.

Seed produces the scenario world of `docs/MARKETPLACE_PLAN.md` §15: 15 roles (11 platform, 4 outlet) · 37 permissions · 4 outlets (PN Hazaribagh with courier, PN Ranchi, Green Leaf, Bloom Garden) and their delivery areas · 2 markets with city prices · 11 platform and 3 outlet products (one pending review) · stock and partner listings · geocodes for the scenario pincodes · 3 collections · 5 customer segments · 8 commerce rules.
