# Location Resolution & Delivery Availability — Design

**Date:** 2026-09-04
**Status:** Approved for planning
**Slice:** Location resolution + delivery availability + 3 missing admin pages

---

## 1. Goal

Answer one question anywhere in the app, for logged-in and anonymous visitors alike:

> Can this product reach this pincode, in which commerce mode, how fast, and at what delivery fee?

Today nothing can answer it. `buildCommerceContext()` (`lib/actions/commerce.ts:15`) requires a session, a non-empty cart, and a saved default address before it can find a service zone. A visitor browsing a product page has no location at all, so Quick commerce is invisible to them.

## 2. Non-goals

- No frontend redesign. Components added here are functional and use existing design tokens. The editorial redesign is a separate slice.
- No polygon-drawing admin UI. Zone coverage is generated from center + radius for now.
- No rider dispatch, live tracking, or demand heatmaps. H3 makes these possible later; they are not built here.
- No automated test suite. Per standing project instruction, verification is manual against a running dev server plus `tsc --noEmit`. See §13.

## 3. Architecture

```
                    pn_location cookie  ──┐
                                          │
  user's default Address (fallback)  ─────┤
                                          ▼
                          resolveCustomerLocation()
                                          │
                                          ▼
                          resolveServiceZone()
                    1. exact pincode  2. H3 cell  3. radius
                                          │
                    ┌─────────────────────┴─────────────────────┐
                    ▼                                           ▼
        checkDeliveryAvailability()                    buildCommerceContext()
        (PDP, product cards, header)                   (cart, checkout, orders)
                    │                                           │
                    ├── Product.quickEnabled                    │
                    ├── ServiceZone.quickEnabled                │
                    ├── Inventory.available > 0                 │
                    ├── operatingHours window                   │
                    ├── calculateETA()                          │
                    │                                           │
                    └──────────► calculateDelivery() ◄──────────┘
                                 (existing rule engine —
                                  single source of fee truth)
```

### New files

| File | Responsibility |
|---|---|
| `lib/location.ts` | Resolve a visitor's location and the service zone covering it |
| `lib/delivery-availability.ts` | Answer availability + ETA + fee for a product at a pincode |
| `lib/maps.ts` | Server-side Google Maps REST calls (geocode, reverse geocode, distance matrix) |
| `lib/h3.ts` | Thin wrapper over `h3-js` — cell for a point, cells covering a disk |
| `lib/actions/location.ts` | `setLocation()` / `clearLocation()` server actions (only legal place to write the cookie) |
| `components/customer/pincode-checker.tsx` | Client component — pincode input, availability result |
| `components/customer/delivery-promise.tsx` | Header chip: "Deliver to 825301 · Quick ~30 min" |
| `app/(admin)/admin/coupons/page.tsx` | Legacy coupon management UI |
| `app/(admin)/admin/stock/page.tsx` | Inventory table with adjust action |
| `app/(admin)/admin/locations/page.tsx` | Fulfilment locations + service zones, with coverage regeneration |

### Modified files

| File | Change |
|---|---|
| `prisma/schema.prisma` | `PincodeGeo` model; H3 + center fields on `ServiceZone`; standard ETA day range on `ServiceZone` |
| `lib/actions/commerce.ts` | `buildCommerceContext()` uses `resolveCustomerLocation()` instead of the inline pincode query |
| `lib/commerce/delivery.ts` | Fix hardcoded default fee; fix free-delivery threshold detection |
| `app/(customer)/layout.tsx` | Delivery promise chip in header |
| `app/(customer)/shop/[slug]/page.tsx` | Pincode checker |
| `components/customer/product-card.tsx` | Quick ETA badge, rendered only when Quick actually resolves |
| `.env.example` | Two Maps keys |

---

## 4. Location resolution

### `resolveCustomerLocation(): Promise<ResolvedLocation | null>`

Fallback chain, first hit wins:

1. **`pn_location` cookie** — `{ pincode, lat, lng, zoneId }`, JSON, URL-encoded.
2. **User's default `Address`** — only if authenticated. `latitude`, `longitude`, `pincode` columns already exist.
3. **`null`** — caller renders the "enter your pincode" prompt.

The cookie is deliberately **not `httpOnly`**: a pincode is not a secret, and the checker prefills from it without a server roundtrip. `maxAge` 90 days, `sameSite: "lax"`, `path: "/"`.

Next.js 16 constraint (verified in `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/cookies.md`): `cookies()` is async, and `.set()` is illegal during Server Component render. All writes therefore go through the `setLocation()` server action.

### `resolveServiceZone(pincode, lat?, lng?): Promise<ServiceZone | null>`

Three steps, cheapest first, short-circuiting:

**Step 1 — exact pincode.** `ServiceZone where pincodes has pincode and isActive`. No Maps call. Covers every currently seeded zone.

**Step 2 — H3 cell membership.** Needs coordinates. If none supplied, look up `PincodeGeo`; on a miss, geocode once via `lib/maps.ts` and persist the row. Then `latLngToCell(lat, lng, 8)` → `ServiceZone where h3Cells has cell and isActive`.

**Step 3 — radius fallback.** Only for zones with an empty `h3Cells` (not yet regenerated). Haversine from the zone's fulfilment location coords against `zone.radius` km.

Ambiguity rule: if more than one active zone matches, pick the one whose fulfilment location is nearest the customer. Deterministic, and it favours the faster delivery.

### H3

`h3-js` v4. **Not** `h3` on npm — that is unjs's HTTP framework, an unrelated package.

Resolution 8: ~0.74 km² per cell, ~460 m edge. Hazaribagh Zone A (radius 10 → ~314 km²) is roughly 425 cells. Res 7 is too coarse for a delivery boundary; res 9 stores ~3,000 cells for precision nobody can act on.

`lib/h3.ts` exposes exactly two functions so the dependency stays swappable:

```ts
export function cellForPoint(lat: number, lng: number, res = 8): string
export function cellsCoveringDisk(lat: number, lng: number, radiusKm: number, res = 8): string[]
```

`cellsCoveringDisk` uses `gridDisk()` around the center cell, ring count derived from radius ÷ edge length.

**Honest limitation, recorded on purpose:** generating cells from center + radius produces the same coverage a radius check would. The gain is structural, not immediate — when a polygon-drawing admin UI lands, `polygonToCells()` replaces the generator and neither the resolver nor any caller changes.

---

## 5. Delivery availability

```ts
checkDeliveryAvailability(
  productId: string,
  pincode: string,
): Promise<DeliveryAvailability>

type DeliveryAvailability = {
  zone: { id: string; name: string } | null
  standard: ModeAvailability
  quick: ModeAvailability
}

type ModeAvailability =
  | { available: true; eta: string; etaMinutes?: number; etaDays?: [number, number]
      fee: number; freeAbove: number | null }
  | { available: false; reason: string }
```

### Quick gate

All four must hold. Each failure returns its own customer-readable reason — never a bare "unavailable":

| Check | Source | Reason on failure |
|---|---|---|
| `Product.quickEnabled` | product row | "Not available for Quick delivery" |
| `ServiceZone.quickEnabled` | zone row | "Quick isn't live in your area yet" |
| `Inventory.available > 0` at `zone.fulfilmentLocationId` | inventory | "Out of stock near you" |
| now inside `zone.operatingHours` | zone row | "Quick delivers 9 AM – 7 PM" |

Inventory lookup rides the existing `@@unique([variantId, fulfilmentLocationId])` index — sums `available` across the product's variants at that one location.

### Standard gate

No zone required; Standard ships by courier nationwide. Gate is `Product.standardEnabled` plus inventory `available > 0` at *any* location.

### Fee

Availability does **not** read `ServiceZone.deliveryFee` directly. It builds a synthetic single-product `CommerceContext` and calls the existing `calculateDelivery()`. The PDP therefore quotes the same DELIVERY_RULE engine the cart uses — edit a rule in `/admin/rules` and both move together. No second fee code path, no drift.

---

## 6. ETA

### Quick

Features_V2 §60 formula. Every input comes from config; nothing hardcoded:

```
pickingMin = itemCount × PICK_SECONDS_PER_ITEM
packingMin = PACK_MINUTES
assignMin  = RIDER_ASSIGN_MINUTES
travelMin  = Distance Matrix duration, warehouse coords → customer coords
bufferMin  = BUFFER_MINUTES
ETA        = sum, rounded up to nearest 5, presented as a ±5 range
```

Constants live in `lib/constants.ts`, one edit away from becoming admin settings.

Distance Matrix results are cached per `(fulfilmentLocationId, pincode)` — a warehouse doesn't move and a pincode centroid doesn't either, so this is billed once per pair.

### Standard

Day range, not minutes. `ServiceZone.standardEtaDaysMin/Max` when a zone matched; otherwise a national default from `lib/constants.ts`. Same city as any fulfilment location → the shorter range.

---

## 7. Maps integration

Server-side REST only, using `GOOGLE_MAPS_SERVER_API_KEY`. The browser key (`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`) is used solely by Places Autocomplete on the address form.

| Call | Used for | Cached in |
|---|---|---|
| Geocoding | pincode → centroid | `PincodeGeo` (once per pincode, forever) |
| Distance Matrix | warehouse → customer travel time | in-process LRU keyed `(locationId, pincode)` |
APIs to enable: **Geocoding** and **Distance Matrix**. Places is not needed for this slice — see below.

**Places Autocomplete is explicitly out of scope here.** It belongs to the address form, which the redesign slice reworks anyway; building it now means building it twice. The browser key is therefore not used at all in this slice, and `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is added to `.env.example` for the next slice rather than consumed by this one.

**Key restrictions — required, not optional.** The browser key must be restricted by HTTP referrer to the production and localhost origins, and scoped to the Places API only. The server key must be restricted by IP (or left referrer-less and never shipped to the client) and scoped to Geocoding + Distance Matrix. An unrestricted browser key is billable by anyone who views source.

Every Maps call is wrapped so a failure degrades rather than throws: a geocode failure falls back to pincode-only matching; a Distance Matrix failure falls back to a distance-free ETA estimate. Maps being down must never take a product page down.

---

## 8. Schema changes

```prisma
model ServiceZone {
  // ... existing fields ...
  h3Cells            String[]  // res-8 cells covering this zone
  h3Resolution       Int       @default(8)
  centerLat          Float?    // seed point for coverage generation
  centerLng          Float?
  standardEtaDaysMin Int       @default(2)
  standardEtaDaysMax Int       @default(4)
}

model PincodeGeo {
  pincode   String   @id
  lat       Float
  lng       Float
  h3Cell    String
  city      String?
  state     String?
  updatedAt DateTime @updatedAt

  @@index([h3Cell])
}
```

Additive only — every new column is optional or defaulted, so the migration is safe on existing rows. `prisma/seed.ts` gains `centerLat`/`centerLng` for Hazaribagh Zone A (23.9925, 85.3637 — the coords already on its fulfilment location) and generates its `h3Cells` at seed time.

---

## 9. Wiring into the commerce context

`buildCommerceContext()` currently does this at `lib/actions/commerce.ts:48-57`:

```ts
const defaultAddress = await prisma.address.findFirst({ where: { userId, isDefault: true } })
let serviceZone = null
if (defaultAddress?.pincode) {
  serviceZone = await prisma.serviceZone.findFirst({
    where: { pincodes: { has: defaultAddress.pincode }, isActive: true },
  })
}
```

Replaced with `resolveCustomerLocation()` → `resolveServiceZone()`. Consequences:

- An anonymous visitor's cookie pincode now reaches the rule engine, so zone-scoped delivery and promotion rules evaluate correctly before login.
- H3 and radius fallback apply to cart and checkout, not only the PDP.
- One resolution path for the whole app instead of two that can disagree.

---

## 10. Two engine bugs fixed here

Both are in code this slice touches.

**`lib/commerce/delivery.ts:11` — hardcoded default fee.** `const DEFAULT_DELIVERY_FEE_PAISE = toPaise(49)` contradicts the "nothing hardcoded" rule the docs state repeatedly. Replaced with a lookup: a global DELIVERY_RULE with no scope acts as the default; if none exists, fall back to the constant and log a warning so the gap is visible rather than silent.

**`lib/commerce/delivery.ts:59-78` — wrong-zone free-delivery threshold.** The current code `.find()`s the first *unapplied* free-delivery rule and reads its first subtotal condition to build the "add ₹X more for free delivery" message. With several zone-scoped free-delivery rules in play, it can quote Ranchi's ₹399 threshold to a Hazaribagh customer. Fixed by filtering candidates to those whose scope matches the resolved context before selecting a threshold, and picking the lowest reachable one when several qualify.

---

## 11. UI components

**`pincode-checker.tsx`** — on the PDP. Input plus result panel. Submitting calls `setLocation()`, which writes the cookie and revalidates, so the rest of the page (header chip, Quick badge) updates in the same roundtrip. Prefills from the cookie. Shows both modes, with reason strings on failure.

**`delivery-promise.tsx`** — header chip, "Deliver to 825301 · Quick ~30 min", or "Set your pincode" when unresolved. Satisfies Design_System_Guide §25's requirement for delivery information in the nav, which the current header lacks entirely.

**`product-card.tsx`** — the `⚡ ~30 min` badge renders only when Quick genuinely resolves for the visitor's location. Availability for a whole grid is resolved in one batched query in the page's server component, not per card, so a 24-product grid costs one lookup rather than 24.

---

## 12. The three admin pages

All three use server actions that already exist. No new backend work.

**`/admin/coupons`** — `getCoupons()`. Table: code, type, value, min cart, max discount, mode, usage (used/limit), status, date range. Create dialog → `createCoupon()`. Row actions: edit, delete, toggle active. Covers the **legacy `Coupon` model only**; rule-engine coupons stay at `/admin/rules`. A banner states that split, because two coupon systems coexisting is a live trap for whoever operates this.

**`/admin/stock`** — `getInventory()`, `adjustInventory()`. Table: product, variant SKU, location, available, reserved, damaged, threshold. Rows at or below threshold are flagged with an icon and text, never colour alone (Design_System_Guide §27). Filter by fulfilment location. Adjust dialog per row.

**`/admin/locations`** — `getFulfilmentLocations()`, `getServiceZones()`. Two tabs. Locations: name, type, city, pincode, inventory count, active. Zones: name, city, pincodes, quick enabled, fee, free-above, linked location, **coverage cell count**, and a **Regenerate coverage** action running `cellsCoveringDisk(centerLat, centerLng, radius)` and writing `h3Cells`. This is the authoring story for zone coverage until a map editor exists.

---

## 13. Error handling and verification

**Degradation, not failure.** Maps unreachable → pincode-only matching. Geocode miss → pincode-only. Distance Matrix failure → ETA without a travel term, labelled an estimate. No location at all → "Set your pincode to see delivery options", never a broken or empty state.

**Never invent an ETA.** Design_System_Guide §13 is explicit that delivery information must be factual. If travel time can't be computed, the UI says "about 30–45 min" from the config baseline rather than fabricating a precise figure.

**Verification** (manual, per the project's standing no-test-cases instruction): `bunx tsc --noEmit` clean; then against a running dev server — 825301 shows Quick + Standard; 834001 shows Standard only with a zone-miss reason; a zero-stock variant at the Hazaribagh location shows "Out of stock near you"; a request outside 9 AM–7 PM shows the hours reason; the three admin pages load and their sidebar links resolve; coverage regeneration writes a non-empty `h3Cells`.

If automated tests are wanted after all, that is a scope change worth making explicitly — say so and the plan grows a test task per module.

---

## 14. Dependencies

```
h3-js@^4          # Uber H3 — NOT the unjs `h3` HTTP framework
```

One dependency total. Maps is called over REST with `fetch`, so `@googlemaps/js-api-loader` is **not** installed — it is only needed for Places Autocomplete, which §7 puts out of scope.

---

## 15. Open question deferred by design

Polygon-drawn zone coverage. Center + radius generation is approximate and this spec says so. When a second city goes live and the approximation starts costing real deliveries, a map editor writing `polygonToCells()` output into the same `h3Cells` field is the upgrade — and it touches no consumer of the resolver.
