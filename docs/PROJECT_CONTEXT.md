# PEACE NURSERY — Project Context & Handoff

**Last updated:** 7 September 2026
**Branch:** `main`, 40 commits ahead of `origin/main` (nothing pushed yet)
**Health:** `tsc --noEmit` clean · `bun run lint` **0 errors**, 10 warnings ·
`bun run build` compiles

---

## 1. What this is

A dual-mode plant commerce platform from Hazaribagh, Jharkhand:

- **🌿 Standard** — multi-day delivery, full catalogue, nationwide
- **⚡ Quick** — local fast delivery, per-zone assortment, per-zone delivery promise

One account, one cart architecture, one commerce engine; two fulfilment experiences.

---

## 2. Stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | Next.js 16.3.4 (App Router) | **Differs from training data** — read `node_modules/next/dist/docs/` |
| Language | TypeScript 5 · React 19.2.8 | |
| UI | shadcn/ui (base-nova) + Tailwind v4 | |
| DB | PostgreSQL + Prisma 7.10 | client at `generated/prisma`, adapter-pg |
| Auth | NextAuth v5 (Google only) | |
| Payments | Razorpay | |
| Storage | Cloudflare R2 (S3 API) | public catalogue + private customer media |
| Email | Resend + React Email | |
| Maps | Google Geocoding + Places | Distance Matrix **removed** |
| Geo | Uber H3 (`h3-js`), res 8 | zone coverage |
| Admin map | Leaflet + OpenStreetMap | no API key needed |
| Realtime | Firebase (config only) | see §7 |
| Runtime | Bun 1.3.13 | `bun --bun run prisma <cmd>` |

**Scale today:** 40 pages · 27 server-action modules · 99 components · 9 API routes · 53 Prisma models · 7 migrations (`init` on 4 September 2026, then six additive ones).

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
- **Role → permission mappings live in `prisma/seed.ts`.** A staff member with no matching mapping is refused, by design — if someone cannot do their job the fix is a `RolePermission` row, not a weaker guard.
- **Catalogue images must be public URLs.** `next.config.ts` derives `images.remotePatterns` from `CLOUDFLARE_R2_PUBLIC_URL`; without a matching entry every `next/image` on the storefront answers 400. Admin-entered CMS image URLs use a plain `<img>` for that reason.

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

### Location & zones
```
pn_location cookie (or user's default address)
  → resolveServiceZone: exact pincode → H3 cell → radius fallback
  → ServiceZone (fulfilment location, fee, hours, Quick promise, coverage)
```
`lib/commerce/location-context.ts` is the single resolver. Cart/checkout seed it from the cookie; **order creation seeds it from the shipping address**, which is the authoritative destination.

### Quick availability
Four gates, each with its own customer-facing reason: product `quickEnabled` → zone `quickEnabled` → **product in that zone's assortment** (`ProductQuickZone`) → local stock at the zone's fulfilment location → inside operating hours.

### Inventory
Reserve at order creation (inside the same transaction as the order and the coupon redemption), capture on payment, release on failure or cancellation. `Order.inventoryStatus` is the idempotency guard — the client `verifyPayment` and the Razorpay webhook can both fire.

### Media
- **Catalogue** (`products/`, `categories/`, `collections/`, `banners/`) — admin-only upload, **public** URLs. Public on purpose: signed URLs can't be CDN-cached and are useless to crawlers and the Product JSON-LD.
- **Customer** (`reviews/`, `returns/`, `support/`, `avatars/`) — any signed-in user, **private**. Stored as **storage keys, not URLs**; signed on read with a 15-minute TTL via `lib/actions/media.ts`.

---

## 5. Decisions taken, and why

| Decision | Reasoning |
|---|---|
| **Quick delivery time is a flat per-zone preset**, not computed | The old formula summed picking + packing + rider + Distance Matrix travel — a paid API call on the product-page path producing precision finer than the ±range shown, and dead whenever the Maps key failed. A delivery promise is an operational commitment, not a routing prediction. |
| **Distance Matrix removed entirely** | Only fed the ETA above. Geocoding kept — it's what turns a pincode into coordinates for H3. |
| **Leaflet + OSM for the admin map** | No key, no billing, no quota; admin-only so no branding cost. Works today, which Google Maps doesn't. |
| **H3 res 8** (~460 m/hex) | Res 7 too coarse for a delivery boundary; res 9 stores ~3,000 cells for precision nobody can act on. |
| **Zone coverage: RADIUS or MANUAL** | Hand-drawn coverage refuses radius regeneration rather than being silently overwritten. |
| **Postgres is the source of truth for support chat** | Firebase can't identify NextAuth users without a service account, so Firestore rules could only be fully open or fully closed. Chat polls at 8s instead. |
| **Coupon rate limiting keyed by user id, not IP** | The path requires a session, and a user id can't be rotated like an IP — an attacker needs a fresh account per bucket. |
| **Cheapest-unit-free for BUY_X_GET_Y** | What shoppers expect, and it can't be gamed by cart ordering. |
| **`.env.example` is tracked** | Placeholders only; `cp .env.example .env` is the documented onboarding path. |
| **Firebase project is `mern-netflix-clone-ba7de`** | Owner's explicit decision, reusing an existing project. Wired via env vars so swapping is one edit. No customer messages are stored there. |

---

## 6. What needs a human, not code

| Action | Consequence until done |
|---|---|
| `bunx tsx scripts/grant-admin.ts <email> SUPER_ADMIN` (after signing in once) | **Nobody can open `/admin`** — zero role assignments exist |
| Verify peacenursery.in at resend.com/domains; set `EMAIL_FROM` (noreply@) and `EMAIL_REPLY_TO` (support@); ensure Spaceship delivers support@ | Order emails bounce or reply into an empty noreply inbox |
| Two Maps keys — server IP-restricted (Geocoding), browser referrer-restricted (Places) | Current key is **rejected as invalid**. H3 fallback matching and Places autocomplete stay dormant |
| Schedule the reservation cron (`CRON_SECRET`-gated) | Abandoned checkouts hold stock indefinitely |
| Firebase VAPID key + `FIREBASE_SERVICE_ACCOUNT` | Push logs `[PUSH:dry-run]` instead of sending |

---

## 7. Known limitations, stated plainly

- **Firebase carries no data.** Wired and initialised, but support messages live in Postgres. Adding a service account activates realtime without touching the data model.
- **Rate limiting is in-process.** Resets on deploy, doesn't coordinate across instances. Proportionate now; not a security boundary.
- **Auth is Google-only.** No email, no mobile OTP, no guest checkout. This is a settled decision, not a gap.
- **No fulfilment/shipment model.** `Order.status` plus a free-text delivery assignee. No tracking numbers, no split shipments.
- **The admin zone map has never been run by a human** — built and compiling, but it needs a session nobody has yet.
- **No admin screen has ever been rendered by a human.** Same cause: zero role assignments, so `/admin` cannot be opened. The whole admin redesign and the permission model are covered by the type checker, the linter and the production build only. Granting the first admin is the highest-value thing anyone can do here.
- **No product photography exists.** `ProductMedia` has zero rows. Until 7 September 2026 it could not have had any: the uploader was rendered nowhere and `next/image` had no `remotePatterns` entry for the R2 host. Both are fixed, so this is now simply work nobody has done rather than something the software prevents.
- **Roughly the last 25 commits before 6 September had no independent review**, and everything since — the frontend redesign, the admin redesign, and the permission model — was written and self-verified by the same agent. The money and auth paths deserve a second opinion before real customers.
- **The role → permission policy is a first draft.** It was derived from the role names, not from anyone's judgement about who should be able to do what. Worth a read-through before staff exist.
- **Some features in `docs/Features_V2.md` are dropped, not pending.** Payment-method promotions, AI personalisation, community/UGC and the services marketplace were considered and set aside on 5 September 2026. `docs/FUTURE_FEATURES.md` has the reasons and the conditions for revisiting each. The spec predates that decision, so read the spec as history, not as a plan.

---

## 8. Running it

```bash
bun install
cp .env.example .env          # fill in values
bun --bun run prisma migrate dev
bun --bun run prisma db seed
bun dev                        # http://localhost:3000
```

Note: Next 16 refuses a second dev server for the same directory. If one is already running, use it.

Seed produces: 13 roles · 31 permissions · 8 product types · 10 categories · 10 products with variants and inventory · 1 fulfilment location · 1 service zone (Hazaribagh Zone A, 397 H3 cells, 45-minute Quick promise) · 3 collections · 6 customer segments · 7 commerce rules.
