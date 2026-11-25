# Outlet network — architecture and build plan

**Revised:** 15 October 2026 (second pass, after owner review).
**Source requirements:** [`docs/PRD.md`](PRD.md) (owner's PRD v1.0). "PRD §6"
points there.
**Supersedes:** the dual-mode (Standard + Quick) design in `PROJECT_CONTEXT.md`
once Phase 1 lands. Quick commerce is deleted, not parked.

| PRD §22 asks for | Section here |
|---|---|
| 1. Architecture and stack | §2 |
| 2. Screens and user flows | §9, §10 |
| 3. Schema and relationships | §4 |
| 4. Order allocation and fallback | §6 |
| 5. Pricing, commission, settlement examples | §5, §8 |
| 6. Milestones and timeline | §12 |
| 7. Third-party costs | §13 |
| 8. Payment, delivery, integration requirements | §7, §8 |
| 9. Security, backup, recovery | §11 |
| 10. Unresolved decisions | §1, §14 |

---

## 1. Decisions

### 1.1 The model in one picture

Everything that holds stock is an **outlet**. Outlets are either
**platform-owned** (`OWN`, run by Peace Nursery) or **partner** (`PARTNER`,
an independent nursery). Products come in two kinds:

| | Platform product | Outlet product |
|---|---|---|
| Created and edited by | Owner only — name, images, description, sizes, price | The outlet; **goes live only after platform review**, and so does every later content edit |
| Category | Platform categories | Outlet's own categories **and** one platform category (for search and filters) |
| Customer price | Owner, per market (city) | The outlet |
| Who can stock it | Own outlets; partner outlets that pick it from the catalogue and quote a supply price — live for them after approval | Only the outlet that created it |
| Seller of record | Peace Nursery, whoever fulfils | The outlet |
| Shown to the customer as | Peace Nursery — the fulfilling outlet is not named | "Sold by Green Leaf Nursery", with a store page |
| Routing | Router picks the best outlet (§6) | Always its own outlet |
| Nationwide courier | Yes, from own outlets with courier switched on | No — the outlet's local area only |
| Offers / coupons | Owner (platform-funded); partner-funded ones need approval | The outlet, for its own products, no approval |
| Money | Peace Nursery's revenue; partner gets its supply price | Outlet's revenue; Peace Nursery takes a commission |

This is the PRD's **hybrid** commercial model (§21 D1, third option), with a
clear rule for which side each product is on: **the product kind decides.**

### 1.2 What changed from earlier drafts

| Earlier | Now | Why |
|---|---|---|
| 13 Oct: every product sold by outlets, buy box, "other sellers" | Platform products have one price and no seller shown; outlet products show their seller | Owner wants both a controlled catalogue and outlet-run listings |
| 15 Oct (first pass): admin sets every price | Owner sets platform-product prices; outlets set their own products' prices | Owner review, 15 Oct |
| 15 Oct (first pass): pure reseller, no Route | Hybrid: reseller for platform products, commission marketplace for outlet products; partner money via Razorpay Route | Outlet products are sold by the outlet, so Peace Nursery collects on their behalf |
| 15 Oct (first pass): courier from "own stock" | Courier is a switch on each platform-owned outlet; several own outlets possible | Owner review, 15 Oct |
| 13 Oct: outlet rejection = refund | Platform lines re-route; outlet-product lines refund (nobody else sells them) | PRD §6.2 |
| 15 Oct (second pass): outlet products live without review | New outlet products and their content edits need platform approval | Owner review, 17 Oct |

Kept throughout: scoped memberships for RBAC, mixed carts split into
deliveries, the pincode gate, riders belong to an outlet, delivery OTP, COD,
fresh `init` migration, Quick deleted.

### 1.3 Business decisions (PRD §21)

| # | Decision | Status |
|---|---|---|
| D1 | Commercial model | **Hybrid by product kind** (§1.1). Owner agreed to the split; **CA to confirm tax** (§8.6) |
| D2 | Mixed cart | **Allowed; router prefers one delivery** (flow in §6.3). Owner agreed |
| D3 | Price control | **Owner for platform products, outlet for outlet products.** Owner decided 15 Oct |
| D4 | Delivery responsibility | **Per delivery:** `OUTLET_RIDER` (the fulfilling outlet's riders) or `COURIER` (own outlets only, AWB recorded). Default, owner to confirm |
| D5 | Payment methods | **Online at launch; COD per market after Phase 4.** Default, owner to confirm |
| D6 | Rollout | **Hazaribagh first.** Nationwide courier only from platform-owned outlets with courier on. Owner decided 15 Oct |

Confirmed 17 Oct: **partner outlets can stock platform products.** They choose
which ones and quote a supply price for approval; the customer price, images
and description stay the platform's.

Operating rules live in a `Setting` table, editable in `/admin/settings`.
Starting values, all owner-to-confirm:

| Setting | Starting value |
|---|---|
| Outlet accept deadline | 2 business hours, then auto re-route / refund |
| Admin hold deadline | 24 h on hold, then auto-cancel those lines and refund |
| Return window (Route hold) | 48 h after delivery for live plants, 7 days otherwise |
| Stock confirmation expiry | 72 h — unconfirmed stock is not routable |
| Customer self-cancel | Until the delivery reaches `PREPARING` |
| Low-stock threshold | 5 per outlet-variant (overridable) |
| Minimum contribution margin (platform products) | ₹20 per line |
| Commission on outlet products | Per platform category, default 12% |
| Substitution | None |
| Max COD per order | ₹3,000 |

---

## 2. Architecture

Stack (PROJECT_CONTEXT §2): Next.js 16 App Router, self-hosted Postgres with
our own auth and realtime, files in Cloudflare R2 (25 Nov 2026, was Supabase), Prisma 7 as
the only query layer, Razorpay (+ Route), Resend, Web Push, H3. One
deployable app in Docker; modules are folders.

| PRD §17.1 module | Lives in | Status |
|---|---|---|
| Auth and roles | `lib/auth.ts`, `lib/auth-guard.ts` | Rework: scoped memberships (§3) |
| Catalogue | `lib/actions/products*`, `lib/plant-sizing.ts` | Extend: two product kinds, outlet categories, size standards |
| Outlet management | `lib/outlets/` | New |
| Location and serviceability | `lib/commerce/location-context.ts`, `lib/h3.ts` | Rework: per-outlet service areas, markets, courier outlets |
| Pricing engine | `lib/commerce/` (`calculateCheckout`) | Extend: price book + outlet prices feed the existing engine |
| Inventory and reservation | `lib/inventory-reservation.ts` | Rework: per outlet, conditional reserve |
| Cart and checkout | `lib/commerce/checkout.ts` | Extend: delivery groups from the router |
| Routing and orders | `lib/routing/` | New (§6) |
| Payments, refunds, Route | `lib/razorpay.ts` | Extend: transfers, holds, reversals, partial refunds |
| Delivery | `lib/delivery/` | New (rider flow, OTP, COD, courier AWB) |
| Ledger and settlement | `lib/ledger/` | New (§8) |
| Notifications | `lib/email.ts`, `lib/push.ts` + `lib/notify/` | Extend: templates, log, SMS |
| Support | `lib/actions/support*` | Extend: order-linked complaints, outlet visibility |
| Reports | `lib/reports/` | New |
| Audit | `AuditLog` | Extend to every price, stock, outlet, payment, assignment change |

Rules that carry over and get stricter:

- **`calculateCheckout()` is the only place totals are computed.** The router
  decides *where* lines come from; the engine decides *what they cost*.
- **Every outlet-scoped query filters by the outlet id from the caller's
  membership, in the WHERE clause** — never from the URL or body (PRD §16).

---

## 3. Roles, permissions and login

```
User ─< Membership >─ Role ─< RolePermission >─ Permission(resource, action)
          └─ outletId?   (null = platform membership)
```

- `Role.scope` is `PLATFORM` or `OUTLET`. `Role.outletId = null` marks a
  built-in template; an outlet owner can make custom roles for their outlet
  from outlet-scoped permissions only.
- Guard: `requirePermission(resource, action, { outletId? })`. The outlet id
  comes from the session's selected membership.
- Customers have no membership; staff can shop too.

| Scope | Built-in roles |
|---|---|
| Platform | Super Admin, Operations, Catalogue, Finance, Support, Marketing, Analyst (+ custom) |
| Outlet | Owner, Manager, Staff, Rider (+ custom). Own outlets use the same roles |

About 80 permissions as `resource:action` (`order:accept`, `stock:update`,
`product:create`, `price:set`, `coupon:create`, `settlement:view`,
`outlet:suspend` …). The matrix lives in `prisma/seed.ts`. Outlet-scoped
permissions include creating and pricing **outlet products**; platform
products need platform permissions.

**Login routing:** platform membership → `/admin`; outlet membership →
`/outlet` (switcher if several); rider-only → `/rider`; none → storefront.

**Entry points:** `/outlet/apply` (public application),
`/outlet/invite/[token]` (staff and riders).

---

## 4. Data model

Fresh `init` migration and a rewritten seed. Nothing is in production.

**As built in Phase 1** (`prisma/schema.prisma` is the source of truth; the
outline below is the target, and later phases add to it):

- `Listing` and `Stock` are one model, **`Inventory`**: an outlet's stock of a
  variant plus, for a platform product at a partner, its listing terms
  (`listingStatus`, `supplyPrice`, `actualHeightCm`, `listingPhotos`, review
  fields). Only `APPROVED` rows are sellable. One row, one lock, one query.
- An **outlet product's price is `ProductVariant.price`** — only its outlet
  sells it, so a separate `sellPrice` would be a copy. Platform products use
  `ProductVariant.price` as the national price, overridden per city by
  **`MarketPrice`** (append-only = price history). `VariantPrice` below is
  that model.
- **Delivery fees stay in the rule engine**: a `DELIVERY_RULE` scoped to an
  `OUTLET` (new scope type, with `MARKET`) is that outlet's local fee; the
  unscoped rule is the courier fee. No `feeSlabs` column.
- **Courier reach lives on `Outlet`** (`courierEnabled`, ETA days,
  `courierExcludedPrefixes`) instead of a `NATIONWIDE` service area.
- `Membership(userId, roleId, outletId?)` replaces `UserRole`; `Role.scope` is
  `PLATFORM` or `OUTLET`. Customers hold no role.
- **`Delivery` is also the assignment** (Phase 3). An outlet rejecting or
  letting an offer lapse closes its row as `REJECTED` and the lines that can
  travel move to a new delivery, so an order's REJECTED rows are the outlets
  already tried. No separate `Assignment` table; one outlet per delivery
  row makes "fulfilled twice" impossible by construction. `OrderItem` carries
  `deliveryId`, `kind` and `cancelledAt`; `OrderStockMovement` belongs to a
  delivery and is deleted when that delivery's stock is released.
- **`Refund`** rows are written before the gateway is asked; a failure stays
  `FAILED` on `/admin/deliveries` for an operator.
- Not yet built (their phase adds them): `CommissionPlan`, `LedgerEntry`,
  `CashCollection`, `Setting`, Razorpay linked-account fields.

### 4.1 Entities

```
── Outlets and places ────────────────────────────────────────────────
Outlet           type OWN|PARTNER, status APPLIED|APPROVED|ACTIVE|SUSPENDED|REJECTED,
                 slug, displayName, logo, banner, about, legalName, GSTIN?, PAN,
                 address, lat/lng, hours, closures[], dailyCapacity, prepDays,
                 cutoffTime, codEnabled, codMax, courierEnabled (OWN only),
                 razorpayAccountId (PARTNER), bank (encrypted), commissionPlanId,
                 agreementVersion, agreementAcceptedAt, qualityScore, reliabilityScore
ServiceArea      outletId, mode RADIUS|MANUAL|PINCODES|NATIONWIDE, h3Cells[], pincodes[],
                 etaDaysMin/Max, feeSlabs json, freeAbovePaise, minOrderPaise
                 (NATIONWIDE only when outlet.courierEnabled)   replaces ServiceZone
Market           name (Hazaribagh, Ranchi, National), pincodes[]  — price area for
                 platform products; "National" is the catch-all
ChangeRequest    outletId, kind SERVICE_AREA|SUPPLY_PRICE|BANK|PLATFORM_PRODUCT_REQUEST|
                 OUTLET_PRODUCT_EDIT|PLATFORM_OFFER, payload json, status, reviewedBy, reason

── Catalogue ─────────────────────────────────────────────────────────
Category         (existing) + ownerOutletId? (null = platform category)
Product          (existing) + kind PLATFORM|OUTLET, ownerOutletId?, productCode,
                 botanicalName, cultivar, platformCategoryId (required),
                 deliveryRestriction NONE|LOCAL_ONLY|NO_COURIER,
                 status DRAFT|PENDING_REVIEW|ACTIVE|REJECTED|UNLISTED
ProductVariant   (existing) + variantCode, sizeStandardId?, heightMinCm, heightMaxCm,
                 potDiameterCm, potType, packagingCostPaise, hsn, gstRate
SizeStandard     categoryId, label, heightMinCm, heightMaxCm, measurementNote
VariantPrice     variantId, marketId? (null = national), pricePaise, comparePaise,
                 effectiveFrom, effectiveTo?, createdBy   — platform products only,
                 append-only = price history
BundleComponent  (existing) — every component reserved at one outlet

── Listings and stock ────────────────────────────────────────────────
Listing          outletId, variantId (unique pair), status ACTIVE|PAUSED,
                 sellPricePaise?, comparePaise?   ← outlet products (outlet sets)
                 supplyPricePaise?, compliance PENDING|APPROVED|REJECTED,
                 actualHeightCm, photos[]          ← platform products at a PARTNER
                 (own outlets list platform products with neither)
Stock            outletId, variantId, onHand, reserved, qualityHold, confirmedAt,
                 lowStockAt?                                   replaces Inventory
StockMovement    stockId, delta, reason, refId, actorId, at

── Orders ────────────────────────────────────────────────────────────
Order            userId, number, status, paymentStatus, method ONLINE|COD,
                 addressSnapshot, marketId, totals
Delivery         orderId, outletId, mode OUTLET_RIDER|COURIER, status, riderId?,
                 awb?, feePaise, promisedDate, otpHash, proofPhoto?, attempt,
                 routeTransferId?
OrderItem        orderId, deliveryId, variantId, kind PLATFORM|OUTLET, sellerOutletId?,
                 snapshot{name, variant, size}, unitPricePaise, qty,
                 discountPaise + fundedBy, supplyPricePaise?, commissionPaise?,
                 packagingCostPaise, taxPaise
Assignment       deliveryId, outletId, outcome OFFERED|ACCEPTED|REJECTED|TIMED_OUT|
                 OVERRIDDEN, reason, actorId, at
OrderStatusEvent (existing) + deliveryId?, actorId

── Money ─────────────────────────────────────────────────────────────
Payment          (existing); unique gateway ids = duplicate-callback guard
Refund           paymentId, deliveryId?, orderItemIds[], amountPaise, reason,
                 gatewayRefundId, transferReversalId?, status
LedgerEntry      outletId, deliveryId?, type, amountPaise (signed),
                 status PENDING|AVAILABLE|SETTLED, reason, actorId
                 unique(deliveryId, type) for system entries
CommissionPlan   per platform category %, fixed fee per line
CashCollection   deliveryId, riderId, amountPaise, mode CASH|UPI, depositedAt, confirmedBy

── Kept ──────────────────────────────────────────────────────────────
User, Address, Cart/CartItem (+ seenPricePaise), Collection, CommerceRule
(+ ownerOutletId?, fundedBy PLATFORM|OUTLET|SHARED, outletSharePct), CouponCode,
Review (+ outlet rating for outlet products), PointsLedger, GiftCard, UserPlant,
SupportTicket (+ deliveryId, photos), ReturnRequest (+ deliveryId, resolution),
Notification, PushSubscription, AuditLog, ContentBlock, SearchQuery,
WishlistItem, PincodeGeo + AreaWaitlist, Setting, NotificationTemplate
```

**Removed:** `commerceMode`, `quickEnabled`, `quickPrice`, `ProductQuickZone`,
`ServiceZone`, `FulfilmentLocation`, `Inventory`, `UserRole`, minute ETAs,
`/admin/quick`, free-text `deliveryAssignee*`, `QUICK_COMMERCE_ENABLED`.

### 4.2 Relationships

```
Outlet 1─* ServiceArea          Outlet 1─* Category (outlet categories)
Outlet 1─* Product (kind OUTLET)
Outlet 1─* Listing *─1 ProductVariant *─1 Product
Outlet 1─* Stock   *─1 ProductVariant
ProductVariant 1─* VariantPrice *─? Market        (platform products)
Order 1─* Delivery 1─* OrderItem   Delivery *─1 Outlet   Delivery 1─* Assignment
Outlet 1─* LedgerEntry
```

### 4.3 Size standards (PRD §3.2)

Platform products: `SizeStandard` rows per category define each band; a
partner's `Listing` declares actual height and photos, and Catalogue staff
approve it only if it fits. Outlet products: the outlet writes its own size
fields; the product review (§10) checks them with the rest of the listing.

---

## 5. Pricing

**Platform product** at a pincode:

```
pincode → Market (first market listing it, else National)
price   = VariantPrice(variant, market, effective now) ?? VariantPrice(variant, national)
then    → engine: PRICE_RULE / PROMOTION_RULE / COUPON_RULE
```

The price does not depend on which outlet fulfils it, so re-routing never
changes the bill.

**Outlet product:** `Listing.sellPricePaise`, set by the outlet, then the
engine (outlet coupons apply only to that outlet's products). Platform rules
the outlet cannot override: banned items, maximum compare-at inflation
(compare price must have been the actual price in the last 30 days), price
floor of ₹1. The first price is reviewed with the product; later price
changes go live at once and are audit-logged. Admin can unlist any product.

**Viability guard (platform products at partners, PRD §4.4):** a partner is
eligible for a line only if

```
marketPrice − supplyPrice − packagingCost − gatewayFee ≥ minMargin
```

Otherwise it is skipped; `/admin/pricing/viability` lists failing combinations.

**Worked examples**

Platform product, Ranchi, fulfilled by Partner A:

| | ₹ |
|---|---:|
| Market price (Mango Medium) | 190 |
| Partner A supply price | −110 |
| Packaging | −10 |
| Gateway 2% | −3.80 |
| **Peace Nursery keeps** | **66.20** ≥ ₹20 → routable |

Outlet product, Green Leaf's Bonsai at ₹1,200, 12% commission:

| | ₹ |
|---|---:|
| Customer pays | 1,200 |
| Commission 12% | −144 |
| GST 18% on commission | −25.92 |
| Gateway 2% (passed through) | −24 |
| TCS 1% (on net taxable value, if applicable) | −12 |
| TDS 0.1% (194-O, if applicable) | −1.20 |
| **Transferred to Green Leaf** | **992.88** |
| **Peace Nursery keeps** | **144** (+ GST it remits) |

Delivery fee belongs to whoever delivers (outlet's own fee slabs) and is
added to that outlet's transfer, net of gateway share.

**History:** `VariantPrice` is append-only; outlet price changes write
`AuditLog`. Orders snapshot every amount in `OrderItem`.

---

## 6. Routing, rejection and split carts

### 6.1 Who can fulfil a line

```
Outlet product  → only its owner outlet; it must serve the pincode
Platform product → candidates:
   own or partner outlets whose ServiceArea covers the pincode, with an ACTIVE
   Listing (approved compliance for partners) and enough confirmed stock
   + own outlets with courierEnabled (NATIONWIDE area) for courier-safe products
filters: outlet ACTIVE · open on the promised day · capacity left ·
         stock confirmed within expiry · viability guard · bundle components together
score:   w_rel·reliability + w_qual·quality + w_margin·margin − w_eta·etaDays
         (+ local-over-courier bonus); weights in Setting
```

### 6.2 Covering the cart (fewest deliveries)

```
1. Outlet-product lines are pinned to their outlet.  → fixed groups
2. For platform lines, prefer an outlet that already has a pinned group and
   can fill the line (it rides in that delivery for free).
3. Else: any single outlet that can fill all remaining platform lines → best score.
4. Else: greedy — take the outlet covering most remaining lines, repeat.
5. A line nobody can fill → "not available to 825301", can't be checked out.
```

### 6.3 What the customer sees (D2)

Example — Hazaribagh, cart has:
Money Plant M (platform), Ceramic Pot 6" (platform), Juniper Bonsai (Green
Leaf's own product).

- **Case A — Green Leaf also stocks the Money Plant and the pot.** Step 2
  puts all three in Green Leaf's delivery. Cart shows one delivery:
  "Arrives Thu 22 Oct · Delivery ₹30". Customer never knows the platform lines
  came from Green Leaf.
- **Case B — Green Leaf stocks only its Bonsai.** Platform lines go to the
  Peace Nursery Hazaribagh outlet. Cart shows:

```
Delivery 1 of 2 · Arrives Thu 22 Oct · ₹40
  Money Plant (Medium) · Ceramic Pot 6"
Delivery 2 of 2 · Sold by Green Leaf Nursery · Arrives Fri 23 Oct · ₹30
  Juniper Bonsai
"Your items come from two nurseries, so they arrive separately."
```

- One payment for everything. Each delivery has its own fee, date, OTP,
  tracking timeline and rider. Cancelling or returning works per delivery.
- The router runs again at checkout with the shipping address (authoritative),
  and once more if stock moved; any change is shown before paying.

### 6.4 Reservation

Placing the order reserves every line at its chosen outlet with a
conditional update, inside the order transaction:

```sql
UPDATE "Stock" SET reserved = reserved + $qty
WHERE id = $id AND "onHand" - reserved - "qualityHold" >= $qty
```

Zero rows → that platform line re-routes once; an outlet-product line, or a
second miss, tells the customer which item just sold out. Postgres row locks
give the "two customers, last plant" guarantee (PRD §5).

### 6.5 Rejection and timeout (replaces "rejection = refund")

After payment (or COD confirmation) each delivery is **offered** to its outlet.
The outlet sees it on `/outlet` with a countdown.

```
OFFERED ──accept──▶ ACCEPTED → PREPARING → …
   │
   │ outlet taps Reject (picks a reason)  or  2 h pass with no answer
   ▼
1. Record Assignment REJECTED / TIMED_OUT with reason; release its reservation.
2. Split the delivery's lines:
   • Outlet-product lines → nobody else sells them → cancel those lines,
     refund their amount (+ the delivery fee if nothing is left), reverse
     any Route transfer. Customer told: "Green Leaf couldn't fulfil your
     Juniper Bonsai. ₹1,230 refunded."
   • Platform lines → run the router again, excluding outlets already tried.
3. Router finds an outlet → new delivery OFFERED to it. Price unchanged.
   If the date moves, customer gets "Your Money Plant now arrives Sat 24 Oct."
4. Router finds none → delivery ON_HOLD in the admin queue. Admin can:
   pick an outlet by hand · fulfil from an own outlet · cancel and refund.
   No action within 24 h → auto-cancel those lines and refund.
```

Admin can also override any live assignment (`order:reassign`, reason
required). A partial unique index on `Assignment(deliveryId) WHERE outcome IN
('OFFERED','ACCEPTED')` keeps one live outlet per delivery, so a line can't be
fulfilled twice by accident (PRD §6.4).

Repeated rejections and timeouts lower the outlet's reliability score, which
lowers its routing score; below a threshold the admin is alerted.

---

## 7. Order lifecycle (PRD §7)

Order status and payment status are separate columns.

**Delivery status:**

```
OFFERED → ACCEPTED → PREPARING → READY
   → OUT_FOR_DELIVERY (rider) | SHIPPED (courier, AWB) → DELIVERED (OTP or photo)
exceptions: ON_HOLD · CANCELLED · DELIVERY_FAILED (reason) → RETRY | RETURNED_TO_OUTLET
```

**Order status** (derived from deliveries + requests): `PLACED · CONFIRMED ·
IN_PROGRESS · PARTIALLY_DELIVERED · DELIVERED · CANCELLATION_REQUESTED ·
CANCELLED · RETURN_REQUESTED · CLOSED`.

**Payment status:** `PENDING · PAID · FAILED · COD_PENDING · COD_COLLECTED ·
REFUND_PENDING · PARTIALLY_REFUNDED · REFUNDED`.

Every transition writes `OrderStatusEvent` with actor and time. Stock: reserve
at placement → `onHand −= qty` at `DELIVERED` → cancel or failure before that
releases; a returned live plant goes to `qualityHold`.

---

## 8. Money

### 8.1 Collection

One Razorpay order per checkout into Peace Nursery's account. Server-side
signature check and the webhook both run; unique gateway ids plus
`Order.inventoryStatus` make a doubled callback a no-op (existing pattern).

### 8.2 What each partner delivery owes the outlet

Computed per delivery at `payment.captured`:

```
  Σ outlet-product lines (after outlet-funded discounts)
− commission + GST on commission on those lines
+ Σ supplyPrice × qty for platform lines it fulfils
+ delivery fee charged on this delivery
− gateway fee share on its own lines and fee
− TCS / TDS where applicable
= transfer amount
```

Platform-funded discounts never reduce the outlet's amount.
Own outlets get no transfer; their money is Peace Nursery's.

### 8.3 Razorpay Route

- On capture, one **Route transfer per partner delivery to the outlet's linked
  account, on hold.** A re-route cancels (reverses) the old transfer and
  creates one for the new outlet.
- `DELIVERED` + return window passed → release the hold → Razorpay settles to
  the outlet's bank (T+2). The ledger moves `PENDING → AVAILABLE → SETTLED`.
- The outlet dashboard shows Pending / Available / Settled. No manual
  "withdraw" button: Peace Nursery never holds an outlet's balance, which is
  what keeps it outside payment-aggregator licensing.
- Razorpay KYC on each partner's linked account is part of onboarding;
  an outlet can't go `ACTIVE` without it.

### 8.4 COD

Rider collects; marks `CASH` or `UPI` (UPI = Razorpay payment link QR, lands
online and then transfers like an online order). Cash collected by a partner's
rider means the outlet holds money owed to Peace Nursery:
platform-line revenue minus supply payable, plus commission on its own lines.
That is a ledger debit, netted from the outlet's next transfers; still owed
after 14 days → invoice and COD switched off for that outlet. Own-outlet
riders deposit cash at the outlet; the manager confirms.

### 8.5 Refunds

Per delivery or per line. Before `READY`: refund, release stock, reverse the
transfer. After `DELIVERED` (complaint upheld): refund the customer; recover
from the outlet by transfer reversal while on hold, otherwise as a ledger
debit — only when the outlet is at fault (admin chooses, reason required).

### 8.6 Reports and tax

Each `OrderItem` snapshots price, discount by funder, supply price,
commission, packaging and tax; contribution (PRD §8.1) is computed from
snapshots only. Reports by date, market, outlet, category; CSV export.

Tax, for the CA: platform-product lines are invoiced by Peace Nursery
under its GSTIN; outlet-product lines by the outlet under its GSTIN (or bill
of supply). Peace Nursery is an e-commerce operator for outlet-product lines,
so GST TCS (s.52, 1%) and TDS (194-O, 0.1%) likely apply to those lines only.
Live plants (HSN 0602) are exempt; pots, soil, fertiliser are taxable.

---

## 9. Panels and screens

### 9.1 Customer

| Screen | What it does |
|---|---|
| Header | "Delivering to **825301** ▾" pill on every page; first visit opens the pincode sheet ("Use my location" is secondary — PRD §2.1) |
| Home / shop / search | **No pincode:** platform products that ship by courier, national price, no dates; adding to cart asks for the pincode. **Pincode inside outlet areas:** those outlets' approved products + platform products deliverable there, with a "Nurseries near you" strip. **Pincode outside every outlet area:** platform products a courier-enabled own outlet can ship there. **Nobody reaches it:** "not available here yet" + waitlist. Filters: price, type, size, arrives-by, sold by |
| PDP — platform product | Market price, size band, "Arrives Thu 22 Oct", natural-variation note |
| PDP — outlet product | Same, plus "Sold by Green Leaf Nursery · ★4.6" linking to the store, and the seller details the E-Commerce Rules require (name, address, GSTIN, grievance contact) |
| `/store/[slug]` | Outlet store page: banner, about, its categories and products |
| Cart | Delivery groups (§6.3); "₹120 more for free delivery" per outlet; price-change notice |
| Checkout | Address decides everything; COD only where outlet and market allow |
| Tracking | One timeline per delivery; rider name and call on the day; OTP large |
| Account → order | Self-cancel until `PREPARING`; report a problem with photos within the window |
| Not served | "We don't deliver to 825xxx yet" + waitlist |

### 9.2 Super admin (`/admin`)

Dashboard (PRD §18 metrics) · Outlets (applications, KYC, own outlets,
courier switch, suspend, scores) · Change requests · Platform catalogue and
categories · Size standards · Outlet products (browse, unlist, policy
reports) · Listing compliance · Price book per market · Viability · Stock
across outlets · Orders, on-hold queue, reassign · Deliveries, COD deposits ·
Finance (ledger, transfers, commission plans, reports, CSV) · Platform
coupons and offers · Support, returns, refunds · Notification templates and
log · Settings · Roles · Audit log · CMS.

### 9.3 Outlet (`/outlet`)

Today (orders to accept with countdown) · Orders (accept / reject with
reason, preparing → ready, QC tick, assign rider, packing slip, invoice) ·
**My products and categories** (create, edit, price, photos, CSV bulk upload;
each new product and content edit waits for review, status and reviewer notes shown)
· Platform listings (pick from catalogue, quote supply price, declare size
and photos) · Stock (update, confirm-all, quality hold) · Coupons and offers
for my products · Store page (logo, banner, about) · Service area and delivery
fees (map; changes need approval) · Hours, closures, capacity, COD · Riders
and staff · Earnings (Pending / Available / Settled, statements) · Complaints
on my deliveries.

Cannot see: other outlets' data, customer lists, platform margins. Customer
contact is visible only on the outlet's open deliveries, masked 7 days after.

### 9.4 Rider (`/rider`, installable PWA)

Today's run (pickups, drops, items, call, Google Maps deep link) · Picked up
→ Out for delivery → Delivered with OTP (photo fallback with reason) · Failed
attempt reasons · COD amount, cash or UPI QR · Cash in hand and deposit ·
History and per-delivery pay.

### 9.5 Notifications (PRD §14)

Events: placed, paid/failed, accepted, re-routed (date change), line
cancelled by outlet, preparing, dispatched, out for delivery, delivered,
cancellation outcome, refund initiated/completed; outlet: new order, deadline
warning, transfer released. Channels: in-app, email, push; SMS (MSG91, DLT)
in Phase 6; WhatsApp later with opt-in. Templates editable; every send logged,
the OTP never.

---

## 10. Other flows

**Outlet onboarding:** `/outlet/apply` → `APPLIED` → ops checklist (visit,
quality, documents) → Razorpay linked account KYC → `APPROVED` → owner accepts
agreement → adds products, listings, stock, service area → `ACTIVE`. Own
outlets are created by the super admin directly.

**Outlet product review:** outlet submits → `PENDING_REVIEW`, visible only in
its panel → Catalogue staff check photos, description, size, platform
category, banned list, price sanity → `ACTIVE` (live in that outlet's areas)
or `REJECTED` with a reason → outlet fixes and resubmits. A content edit on a
live product is a `ChangeRequest`; the live version stays until it is
approved. Price and stock changes apply at once and are audit-logged.

**Platform product listing by a partner:** outlet picks a catalogue product →
quotes supply price, declares actual size, uploads photos (for review only;
customers see the platform's images) → compliance + viability check →
approved → routable in that outlet's areas.

**Complaint / damage (PRD §10.2, §15):** report within the window with photos
→ ticket on that delivery, visible to the outlet → support decides replace /
refund / partial / reject per the policy in Settings → replacement is a new
zero-price delivery, routed normally → outlet quality score updated.

**Quality:** score = 1 − upheld quality complaints ÷ deliveries (60 days).
Below threshold → alert; repeated → suspension (routing and the outlet's
products stop immediately; open deliveries continue).

---

## 11. Security, backup, recovery (PRD §16)

- `requirePermission` on every action; outlet id only from membership;
  customer actions scoped by user id in WHERE.
- Bank details and KYC: encrypted columns, shown masked; bank change goes
  through `ChangeRequest` (payout fraud is the main outlet-side risk).
- Sensitive actions (platform price change, refund > ₹2,000, suspension,
  transfer release override) need a confirm dialog with reason and write
  `AuditLog`.
- Rate limiting moves from in-process to Postgres-backed before outlets go live.
- Customer data minimised and masked for outlets; DPDP Act 2023 notice and
  consent at signup; WhatsApp only with opt-in.
- **Backups:** `pg_dump` every 12 hours kept 30 days (infra/docker-compose.yml),
  copied daily to Cloudflare R2, encrypted (infra/offsite.sh); uploads live in R2.
  Monthly restore drill (docs/DEPLOYMENT.md "Backups").

---

## 12. Phases

Each phase ends with `tsc --noEmit`, `bun run lint` and the smoke suite green,
committed on its own. PRD §17.3 scenarios become smoke tests in their phase.

| Phase | Ships | PRD §17.3 tests | Size |
|---|---|---|---|
| 1. Foundation ✅ | Fresh schema + seed (the §15 world), memberships + platform guards, Quick deleted, outlets + service areas admin, markets + city price book, size standards, pincode pill + gate + waitlist, outlet-product review (publish / reject), per-line reservation from reachable outlets | last plant (E1, at the reservation layer) | L |
| 2. Outlet panel and admin control ✅ | `/outlet/apply`, the `/outlet/[slug]` panel (today, own products + store categories, platform listings with supply price, stock + confirm-all, delivery areas by request, own delivery fees, store profile, team), `/admin/approvals` (applications, outlet products, listings with size-band and margin check, area and product-edit requests), `/store/[slug]`, sign-in routing by membership, audit on every outlet write | outlet isolation (45-outlet) | L |
| 3. Routing, checkout, orders ✅ | `route()`, reservation, delivery groups, online payment, offer → accept / reject / timeout → re-route / refund / hold, admin override, notifications + templates | last plant · outlet rejects · callback twice · price changes in cart | XL |
| 4. Delivery ✅ | Rider PWA, OTP, proof, failed delivery, COD collect + deposit, courier AWB, COD switch | failed delivery and refund | L |
| 5. Money ✅ | Route linked accounts, transfers on hold, release after window, reversals, ledger, COD netting, commission plans, earnings view, finance reports, CSV | settlement after commission and adjustments | L |
| 6. After-sale and quality ✅ | Self-cancel, complaints with photos, replace / refund / partial, recoveries, scores, suspension, SMS | cancel after payment · partial fulfilment | L |
| 7. Reports, SEO, polish ✅ | Dashboard metrics, filters, location and store landing pages (served areas only), sitemap, analytics events | — | M |

Before any real customer: an independent review of `lib/commerce/`, payments,
orders, routing and `lib/auth-guard.ts` — all written and self-checked by one
agent so far.

Phase 2 as built: outlet permissions are `outlet_*` resources checked only
against a membership at that outlet (`lib/outlet-guard.ts`); `ChangeRequest`
holds area changes and edits to live outlet products; delivery fees are the
outlet's own OUTLET-scoped rules, set without approval; team members are
invited by email and join only when they accept, signed in with that address
(an owner can't add anyone without consent or learn who has an account);
only members of an ACTIVE outlet may upload catalogue photos; stale stock
is flagged but not yet excluded from routing (Phase 3).

Phase 3 as built: `lib/routing.ts` (`route()`: outlet products pinned,
platform lines ride along with an outlet already sending something, then
greedy fewest deliveries in coverage order, partner margin guard) feeds the
cart, checkout and `createOrder` alike; `calculateCheckout` prices one fee
per delivery from that outlet's own rules (`context.deliveryGroups`).
`lib/deliveries.ts` holds the lifecycle — offer on payment (idempotent, so a
replayed capture offers once), accept, step through to `DELIVERED`, reject
or lapse → outlet-product lines dropped and refunded, platform lines on
`ON_HOLD` and re-offered to the next outlet, hold expiry → cancel and refund
— with every transition a conditional update on the current status. The
clock is `/api/cron/delivery-deadlines` (every 15 min) plus a best-effort
sweep whenever an outlet or `/admin/deliveries` opens orders. Placing refuses
a total the customer didn't see (E2). The order's status is derived from its
deliveries, through one `applyOrderStatus` the admin dropdown also uses.
Fixed on the way: the unscoped ₹99 courier fee was overriding every outlet's
local fee (the highest-priority SET_DELIVERY_FEE now wins), and
`createNotification` moved out of the server-action file (it let any client
notify any user).

Phase 3 shortcuts, each with its owner phase: deadlines are plain hours, not
business hours, and routing preference is coverage order, not a weighted
score (Phase 6, with the scores); stale stock still isn't excluded from
routing (Phase 5, when partners hold stock); a reservation lost to a race
asks the customer to try again instead of re-routing once; notification templates
are code, not editable rows; a gift-card-paid share of a partial refund is
left to an operator. Login routing for riders waits for their app (Phase 4).

Phase 4 as built: a rider is any outlet member whose role has
`outlet_rider:deliver` (the RIDER role has only that; owners and managers
too). The outlet picks the rider on a LOCAL delivery; leaving the outlet
(READY → OUT_FOR_DELIVERY, by the rider in `/rider` or by the outlet) makes
a fresh 4-digit OTP shown only on the customer's order page, never in a
message. Only the assigned rider closes it: the OTP (5 wrong tries, then
photo only) or a doorstep photo in the private `proofs/` folder with a
reason, plus the cash on COD. Each delivery collects its own lines and fee;
the order's last open delivery collects what's left. CASH is a
`CashCollection` with the rider until a manager confirms it in the orders
page; UPI is a Razorpay payment link, checked as paid before the drop can
close. Failed attempts (rider, or the outlet for a courier RTO) go to
`DELIVERY_FAILED`; the outlet sends it again (new attempt, new OTP) or takes
it back, which cancels, restocks and refunds through `cancelDelivery`. The
order status holds still while an attempt has failed. Courier deliveries
need the AWB to ship, and the outlet marks them delivered. COD is offered
only when the market and every delivering outlet allow it, no delivery goes
by courier, and the total is at most ₹3,000 (`codAllowed` in
`lib/routing.ts`, checked by the quote and `createOrder`). `/rider` is
installable (`public/rider.webmanifest`); a rider-only account lands there
after sign-in. The admin deliveries page shows failed attempts and cash not
yet handed in.

Phase 4 shortcuts: the UPI link is polled when the rider closes the drop
(no `payment_link.paid` webhook), and the gateway payment id isn't stored
for later refunds (Phase 5/6); cash not handed in isn't netted or used to
switch COD off yet (Phase 5); the rider app has no offline mode or service
worker of its own; a taken-back delivery refunds its fee too.

Phase 5 as built: money with partners lives in `lib/settlement.ts` and an
append-only `OutletLedgerEntry` (paise, signed; the balance is the sum).
A partner delivery earns once, when DELIVERED (`settleDelivery`, called by
`completeDelivery` and the courier DELIVERED step): §8.2's formula with the
line's price as sold, the supply price from its `Inventory` row, the
commission from its platform category (`Category.commissionRate`, default
12%), GST 18% on commission, TCS 1% and TDS 0.1% on outlet lines, and the
2% gateway share on its own lines and fee unless paid in cash. Supply price
and commission are frozen onto `OrderItem` then. A partner rider's cash is a
`COD_CASH` debit. `payOut` then sends a positive balance as a Route transfer
out of the customer's payment (or the UPI-at-door payment, now stored on
`CashCollection.gatewayPaymentId`), on hold until 48 h (all plants) or 7
days after delivery; Razorpay releases it itself. The TRANSFER row is written
under a lock on the outlet before the gateway call and deleted if refused.
`recoverFromOutlet` debits a partner and reverses transfers still on hold
(Phase 6 will call it from complaints); admins can adjust a balance with a
reason. `/api/cron/settlements` (daily) retries payouts and switches COD off
for a partner still owing cash after 14 days. `/admin/finance` (new
`finance:read/update`, held by SUPER_ADMIN, FINANCE_MANAGER and, read-only,
ADMIN) shows balances, the Route account per partner, commission per
category, a date-range report by outlet and a CSV of every delivered line;
`/outlet/[slug]/earnings` (`outlet_earnings:read`, owner and manager) shows
on hold / released / owed and the statement. A partner can't be made ACTIVE
without its `razorpayAccountId`. Partner stock not confirmed in 72 h is no
longer routed to (`confirmedAt` now defaults to the row's creation).
Fixed on the way (security review of Phase 4): an OTP try is spent before
the comparison, atomically; a COD order can't be re-routed to an outlet that
can't collect cash or to a courier, and a delivery with cash still due can't
be marked delivered from the outlet panel; a photo handover tells the
customer; `/rider` hides deliveries from outlets the rider has left.

Phase 5 shortcuts: earnings move to the outlet when delivered, not at
capture as §8.3 first said — nothing before delivery needs reversing, and the
hold still covers the return window. A payment's room is shared by every
outlet on a split order, so one partner can use it up and the other waits
for its next payout. "On hold / released" is read from our ledger's
`releaseAt`, not from Razorpay's settlement webhooks. A COD-only partner
with a positive balance (rare: platform-funded discounts) waits for its
next online order. Reports total in memory.

Phase 5 follow-up (security review): a partner's supply price is frozen onto
the line when its delivery is offered (`freezeSupply`), from the APPROVED
listing, so a later edit can't change an order already on its way; a Route
transfer whose outcome is unknown (timeout, 5xx) keeps its ledger row with no
transfer id ("sending" in `/admin/finance`) for someone to check in Razorpay,
and only a clear 4xx refusal frees the balance. Courier deliveries settle on
the outlet's word, which is safe only because courier is own-outlets only.

Phase 6 as built: a customer cancels the whole order while every live
delivery is still AWAITING_PAYMENT / OFFERED / ACCEPTED / ON_HOLD, else one
delivery at a time (`cancelMyDelivery`), refunded its lines and fee if paid.
A complaint (`ReturnRequest`, now per delivery and lines) needs at least one
photo from our `returns/` upload and must land inside the window — 48 h after
delivery for a plant, 7 days otherwise — with one open per delivery; the
outlet's team is told and sees it, photos included, on its orders page.
Support decides at `/admin/returns` (`resolveComplaint`, `order:refund`,
claimed with a conditional update): REPLACE sends the same lines again at ₹0
as a new delivery routed the normal way (`replaceLines`), REFUND gives back
the lines' share of what was paid, PARTIAL an amount up to that, REJECT
nothing; refunds above ₹2,000 ask again in the browser. "Outlet at fault"
charges a partner back (`recoverFromOutlet`, by default what the customer
got, or the lines' value for a replacement) and counts as a quality strike.
Collected COD is refunded through the UPI-at-door payment when there is one;
cash is recorded FAILED "pay it back by hand" for the deliveries page.
Quality = 1 − upheld strikes ÷ deliveries over 60 days, scored from 10
deliveries; under 95% the staff who can suspend are told, under 85% a partner
is suspended at once (routing and its products stop; open deliveries carry
on). The score shows on the outlet's Today page and `/admin/outlets`. Offer
deadlines count opening hours (9 to 7 IST, every day). SMS goes through
MSG91's Flow API with one DLT template per event (dispatched, delivered,
failed, cancelled), dry-run without keys, every attempt in `MessageLog`
with the phone masked; the OTP is never texted.

Phase 6 shortcuts: ~~one opening window for every outlet~~ (done: each
outlet sets `openHour`/`closeHour`, offer deadlines count them); ~~routing
ignores the quality score~~ (done: an outlet below QUALITY_ALERT_SCORE drops
behind healthy ones in its group, `lib/routing.ts`); a
replacement nobody can send expires off hold refunding ₹0, so the operator
refunds the complaint instead; notification templates are still code;
support chat stays off (`SUPPORT_CHAT_ENABLED`) until someone staffs it, and
complaints are the outlet-visible channel meanwhile. Support chat is now on
(9 Nov 2026), outlets have their own Support line to Peace Nursery, and
customer ↔ rider chat runs per delivery. Templates stay in code: SMS wording
is fixed by DLT registration, so only email and in-app text could move, and
nobody non-technical edits them yet. A line is compensated
once: a new complaint on items with an upheld one is refused, complaint
creation locks the delivery row, and a whole-order cancel only cancels
deliveries still cancellable, marking the order cancelled only if all were.

Phase 7 as built: `/admin` opens on the work queue (orders today, deliveries
waiting on an outlet, on hold, accepted but not out, open complaints, refunds
pending or needing a person) and the last 30 days delivered: gross order
value, partner payables, estimated contribution, owed to partners now, sales
by outlet and orders by city (`lib/ops-metrics.ts`). The finance report and
its CSV filter by outlet, city (market pincodes) and top-level category.
`/delivery/[city]` exists only for a market an outlet covers with its own
riders (`lib/served-markets.ts`; courier-only cities get no page), lists the
nurseries and what that city can order at its prices; the sitemap adds those
and live partner stores, which now carry a canonical. The shop gains "Sold
by" for partners delivering to the visitor. Funnel events (product view, add
to cart, checkout started) are anonymous beacons to `/api/events` into
`AnalyticsEvent`; orders placed come from the orders; `/admin/analytics`
shows the funnel.

Phase 7 shortcuts: ~~no price filter in the shop~~ (done: price bands match
the live market price, else the national price); contribution is before gateway fees and own-outlet costs; no
third-party analytics (add GA4 or similar behind a consent banner when
marketing asks); report sums run in memory (`deliveredLines`).

Launch line: own outlets only, online payment → after Phase 3. With partner
outlets → after Phase 5 (they can't be paid before). COD in a market → after
Phase 6.

---

## 13. Third-party services (approximate; check current pricing)

| Service | Used for | Cost at launch |
|---|---|---|
| Oracle Cloud Always Free | Server: app, Postgres, files, backups | ₹0 (A1, 2–4 OCPU) |
| Vercel Pro | Hosting | ~$20/month per member |
| Razorpay | Collection, refunds, payment links | ~2% per transaction |
| Razorpay Route | Outlet transfers | Small fee per transfer — confirm with Razorpay |
| Resend | Email | Free to 3,000/month, then ~$20 |
| MSG91 or similar | SMS (DLT templates) | ~₹0.20–0.30 per SMS |
| Google Maps | Geocoding, Places | Inside free credit at this scale |
| Courier aggregator (later) | AWB booking for courier outlets | Per shipment; manual AWB entry until volume justifies |
| Backup target (R2/B2) | Weekly dumps | <$1/month |

---

## 14. Still open (owner, not code)

1. Confirm D4, D5 and the starting settings in §1.3.
2. CA: hybrid tax treatment, TCS/TDS on outlet lines, GST on delivery fees (§8.6).
3. Razorpay: Route eligibility for the business and transfer fees.
4. Lawyer: outlet agreement (listing policy, quality, liability, data handling).
5. Size bands per category; commission rate per category; minimum margin.
6. Cancellation, damage and replacement policy wording.
7. Which partners start in Hazaribagh.

---

## 15. Acceptance scenarios

Seed world: **PN Hazaribagh** (OWN, 15 km local, courier ON), **PN Ranchi**
(OWN, 12 km, courier OFF), **Green Leaf** (PARTNER, Hazaribagh 8 km),
**Bloom Garden** (PARTNER, Ranchi 10 km). Platform prices: Money Plant M
₹249 Hazaribagh / ₹269 Ranchi / ₹299 National; Ceramic Pot 6" ₹349; Areca
Palm L (local only) ₹1,099 / ₹1,149. Outlet products: Green Leaf Juniper
Bonsai ₹1,200; Bloom Orchid ₹899; Green Leaf Terracotta (pending review).
The seed builds this world so each scenario can become a smoke test.

| # | Situation | Expected |
|---|---|---|
| 1 | No pincode | Courier-shippable platform products at National price, no dates, no outlet products; add to cart asks for the pincode |
| 2 | 825301 Hazaribagh | Hazaribagh prices, local dates, "Nurseries near you: Green Leaf", Bonsai "Sold by Green Leaf"; no Terracotta, no Orchid |
| 3 | 560001 Bengaluru | Courier from PN Hazaribagh only: Money Plant ₹299, Pot ₹349; Areca hidden (local only); no outlet products |
| 4 | Pincode no outlet or courier reaches | "Not available here yet", waitlist, cart disabled |
| 5 | 834008 Ranchi, Money Plant | ₹269 regardless of source; PN Ranchi has none → routed to Bloom; Bloom not named; Orchid "Sold by Bloom Garden" |
| 6 | Hazaribagh: Money Plant + Bonsai | One delivery from Green Leaf; transfer = Bonsai net of commission + Money Plant supply price + fee |
| 7 | Hazaribagh: Bonsai + Pot + Areca | Two deliveries (PN Hazaribagh, Green Leaf), one payment, separate fees, dates, OTPs |
| 8 | Green Leaf rejects scenario 6 | Bonsai refunded, transfer reversed, Money Plant re-routed to PN Hazaribagh, customer told the new date |
| 9 | Green Leaf adds Terracotta | `PENDING_REVIEW`, invisible to customers; approved → live in Green Leaf's area only |
| 10 | Bloom lists Areca Palm (platform) | Supply quote + photos reviewed; customer sees platform images, text and ₹1,149; routable after approval |
| E1 | Two buyers, last Areca at PN Hazaribagh | One reservation succeeds; the other sees "just sold out" |
| E2 | Owner raises Money Plant to ₹279 while it sits in a cart | Cart shows the change before payment; placed orders keep ₹249 |

---

## 16. Not building (and when to revisit)

Folded in from the retired `FUTURE_FEATURES.md`. Anything here needs a fresh,
dated decision to come back.

| Dropped | Why | Revisit when |
|---|---|---|
| Quick commerce (15 Oct 2026) | Replaced by outlet-local delivery with date promises; minute ETAs are a promise nobody here owns | Not planned |
| Payment-method promotions (5 Sep) | Total is computed before Razorpay knows the method; discount-up-front and cashback-after are different products | Payment-mix data shows a real cost gap, and the owner picks one (cashback is cheap on the points ledger) |
| AI personalisation (5 Sep) | Zero orders to learn from; curated collections win at this size | A few thousand real orders and a catalogue hard to browse |
| Community / UGC (5 Sep) | Empty feeds signal a dead site; moderation has no owner | Repeat customers already talking to us, and someone owns moderation |
| Services marketplace (5 Sep) | A second business with its own ops and money flow | Delivery volume makes services a natural upsell and real providers exist |

---

## 17. Carried over from the retired docs

Still-open items from `REMAINING_FEATURES.md`, placed in phases:

| Item | Phase |
|---|---|
| ~~Delete dead code: `quoteGiftCard`, `getProductReviews`, `getLowStockItems`, `getLowStockCount`; stale doc refs in `schema.prisma` comments~~ done | 1 |
| Structured care attributes (light, soil, pet-safe) as real columns — never regex `careGuide` | 2 (catalogue rework) |
| ~~Support chat (`SUPPORT_CHAT_ENABLED`) on, tickets visible to the outlet~~ done | 6 |
| ~~Soft 404 on unknown product slugs~~ done: `notFound()` in `generateMetadata` returns a real 404 | 7 |
| Product photography (`ProductMedia` empty; `docs/Master_Prompt_To_Generate_Assets.md` is the brief) | Owner, any time |
| Reverse (white-ink) logo asset for Forest Pine backgrounds | Owner, any time |
| Grant the first admin (`scripts/grant-admin.ts`) and render every admin screen once | Right after Phase 1 |
