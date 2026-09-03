# Location Resolution & Delivery Availability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let any page in the app answer "can this product reach this pincode, in which mode, how fast, at what fee" — for logged-out visitors too.

**Architecture:** One resolution path (`pn_location` cookie → user's default address) feeds one zone matcher (exact pincode → H3 cell → radius). A delivery-availability service layers product flags, local inventory, operating hours and ETA on top, and delegates every fee question to the existing commerce rule engine so there is no second fee code path.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, Prisma 7 + PostgreSQL, `h3-js` v4, Google Maps Geocoding + Distance Matrix REST, shadcn/ui (base-nova), Tailwind v4, Bun.

**Spec:** `docs/superpowers/specs/2026-09-04-location-delivery-availability-design.md`

## Global Constraints

- **No automated tests.** Standing project instruction. Every task ends with `bunx tsc --noEmit` plus explicit manual verification against `bun dev`. Do not add test files or a test runner.
- **Read `node_modules/next/dist/docs/` before writing Next.js code.** This Next.js differs from training data (per `AGENTS.md`).
- **Prisma client import is `@/generated/prisma/client`**, never `@prisma/client`. The instance is `import { prisma } from "@/lib/prisma"`.
- **Prisma commands run through Bun with the v7 config:** `bun --bun run prisma <cmd>`.
- **`export const dynamic = "force-dynamic";` is the first line** of every server page that queries the database.
- **`params` and `searchParams` are Promises** — always `await`.
- **Button uses `asChild`** (custom, via `lib/slot.tsx`). Other base-ui components (Dialog, DropdownMenu, Sidebar, Select) use `render`.
- **`Select`'s `onValueChange` returns `string | null`** — always guard: `(v) => v && handler(v)`.
- **Money is paise (integer) inside the engine**, Decimal in the DB, rupees at UI boundaries. Convert with `toPaise` / `toRupees` / `decimalToPaise` from `@/lib/commerce`.
- **Never hardcode colours.** Use semantic tokens (`bg-primary`, `bg-card`, `text-muted-foreground`) or brand tokens (`bg-pn-marigold`) when the colour is the design intent.
- **Never communicate state by colour alone** — pair with an icon and text (Design_System_Guide §27).
- **Maps failures degrade, never throw.** A geocode or distance failure must leave the page working.
- **Commit message trailer** on every commit:
  `Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>`

---

## File Structure

| File | Responsibility |
|---|---|
| `lib/h3.ts` | Two pure functions wrapping `h3-js`. No DB, no I/O. |
| `lib/maps.ts` | Google Maps REST calls. Returns `null` on any failure. No DB. |
| `lib/location.ts` | Resolve visitor location + service zone. Owns `PincodeGeo` caching. |
| `lib/actions/location.ts` | `"use server"` — the only place the location cookie is written. |
| `lib/delivery-availability.ts` | Availability + ETA per product per pincode. Delegates fees to the rule engine. |
| `components/customer/pincode-checker.tsx` | `"use client"` — pincode input + result panel. |
| `components/customer/delivery-promise.tsx` | Header chip showing the current location. |
| `app/(admin)/admin/locations/page.tsx` | Locations + zones, with H3 coverage regeneration. |
| `app/(admin)/admin/stock/page.tsx` | Inventory table + adjust dialog. |
| `app/(admin)/admin/coupons/page.tsx` | Legacy coupon CRUD. |

Boundaries are deliberate: `h3.ts` and `maps.ts` are dependency-shaped leaves with no knowledge of Peace Nursery, so swapping either out touches one file. `location.ts` is the only module that knows how a visitor's location is discovered. `delivery-availability.ts` composes the others and is the only thing UI imports.

---

## Task 1: H3 utility, schema, and seeded coverage

**Files:**
- Create: `lib/h3.ts`
- Modify: `prisma/schema.prisma` (add `PincodeGeo`; extend `ServiceZone`)
- Modify: `prisma/seed.ts` (add centre coords + generate coverage for Hazaribagh Zone A)
- Modify: `package.json` (add `h3-js`)

**Interfaces:**
- Consumes: nothing (first task)
- Produces:
  - `DEFAULT_H3_RESOLUTION: number` (= 8)
  - `cellForPoint(lat: number, lng: number, res?: number): string`
  - `cellsCoveringDisk(lat: number, lng: number, radiusKm: number, res?: number): string[]`
  - Prisma model `PincodeGeo { pincode, lat, lng, h3Cell, city, state, updatedAt }`
  - `ServiceZone.h3Cells: string[]`, `.h3Resolution: number`, `.centerLat/.centerLng: number | null`, `.standardEtaDaysMin/.standardEtaDaysMax: number`

- [ ] **Step 1: Install the dependency**

The package is Uber's geospatial index. `h3` on npm is unjs's HTTP framework — the wrong library.

```bash
bun add h3-js
```

- [ ] **Step 2: Write `lib/h3.ts`**

```ts
import { latLngToCell, gridDisk, getHexagonEdgeLengthAvg, UNITS } from "h3-js";

/**
 * Resolution 8: ~0.74 km² per cell, ~460 m edge.
 * Res 7 is too coarse for a delivery boundary; res 9 stores ~3,000 cells
 * per zone for precision no operator can act on.
 */
export const DEFAULT_H3_RESOLUTION = 8;

/** The H3 cell containing a point. */
export function cellForPoint(
  lat: number,
  lng: number,
  res: number = DEFAULT_H3_RESOLUTION
): string {
  return latLngToCell(lat, lng, res);
}

/**
 * Every cell within roughly `radiusKm` of a point.
 *
 * Adjacent cell centres sit about edge × √3 apart. Dividing by 1.5 instead
 * overshoots slightly, so coverage errs toward including a boundary cell
 * rather than excluding a customer who is genuinely in range.
 */
export function cellsCoveringDisk(
  lat: number,
  lng: number,
  radiusKm: number,
  res: number = DEFAULT_H3_RESOLUTION
): string[] {
  const centre = latLngToCell(lat, lng, res);
  const edgeKm = getHexagonEdgeLengthAvg(res, UNITS.km);
  const rings = Math.max(1, Math.ceil(radiusKm / (edgeKm * 1.5)));
  return gridDisk(centre, rings);
}
```

- [ ] **Step 3: Extend `ServiceZone` in `prisma/schema.prisma`**

Add these fields inside the existing `model ServiceZone` block, after `quickEnabled`:

```prisma
  h3Cells            String[] // res-8 cells covering this zone
  h3Resolution       Int      @default(8)
  centerLat          Float? // seed point for coverage generation
  centerLng          Float?
  standardEtaDaysMin Int      @default(2)
  standardEtaDaysMax Int      @default(4)
```

No index on `h3Cells`. A plain B-tree cannot index a `String[]`, and a GIN index is not worth a migration at single-city scale — `has` queries sequentially scan a handful of rows.

- [ ] **Step 4: Add the `PincodeGeo` model**

Append after the `ServiceZone` model:

```prisma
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

- [ ] **Step 5: Run the migration**

```bash
bun --bun run prisma migrate dev --name add_h3_coverage_and_pincode_geo
```

Expected: migration applies cleanly. Every new column is optional or defaulted, so existing `ServiceZone` rows survive untouched.

- [ ] **Step 6: Seed coverage for Hazaribagh Zone A**

In `prisma/seed.ts`, add the import at the top:

```ts
import { cellsCoveringDisk, DEFAULT_H3_RESOLUTION } from "../lib/h3";
```

Then in the `prisma.serviceZone.upsert` call for `hzb-zone-a`, add to the `create` block (the coords match the fulfilment location already seeded above it):

```ts
      centerLat: 23.9925,
      centerLng: 85.3637,
      h3Resolution: DEFAULT_H3_RESOLUTION,
      h3Cells: cellsCoveringDisk(23.9925, 85.3637, 10),
      standardEtaDaysMin: 2,
      standardEtaDaysMax: 4,
```

- [ ] **Step 7: Reseed and verify coverage landed**

```bash
bun --bun run prisma db seed
```

Then confirm the cell array is populated and plausibly sized:

```bash
bun --bun run prisma studio
```

Expected: `hzb-zone-a` has a few hundred `h3Cells` entries (roughly 400–500 for a 10 km radius at res 8). An empty array or a single cell means `cellsCoveringDisk` is wrong — check the ring calculation before continuing.

- [ ] **Step 8: Typecheck**

```bash
bunx tsc --noEmit
```

Expected: clean.

- [ ] **Step 9: Commit**

```bash
git add lib/h3.ts prisma/schema.prisma prisma/seed.ts prisma/migrations package.json bun.lock
git commit -m "$(printf 'feat: add H3 zone coverage and pincode geocode cache\n\nAdds h3-js and a two-function wrapper, H3 coverage plus centre coords on\nServiceZone, and a PincodeGeo table so each pincode is geocoded once.\nSeeds res-8 coverage for Hazaribagh Zone A from its existing coords.\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

## Task 2: Google Maps client

**Files:**
- Create: `lib/maps.ts`
- Modify: `.env.example`

**Interfaces:**
- Consumes: nothing
- Produces:
  - `geocodePincode(pincode: string): Promise<{ lat: number; lng: number; city?: string; state?: string } | null>`
  - `travelMinutes(origin: LatLng, destination: LatLng): Promise<number | null>`
  - `type LatLng = { lat: number; lng: number }`

Both return `null` on any failure — missing key, network error, non-OK status, empty results. Callers degrade; nothing throws.

- [ ] **Step 1: Write `lib/maps.ts`**

```ts
const GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json";
const DISTANCE_URL = "https://maps.googleapis.com/maps/api/distancematrix/json";

export type LatLng = { lat: number; lng: number };

export type GeocodeResult = LatLng & {
  city?: string;
  state?: string;
};

function serverKey(): string | null {
  return process.env.GOOGLE_MAPS_SERVER_API_KEY ?? null;
}

type GoogleComponent = {
  long_name: string;
  types: string[];
};

function pickComponent(
  components: GoogleComponent[],
  type: string
): string | undefined {
  return components.find((c) => c.types.includes(type))?.long_name;
}

/**
 * Geocode an Indian pincode to its centroid.
 * Returns null on any failure so callers fall back to pincode-only matching.
 */
export async function geocodePincode(
  pincode: string
): Promise<GeocodeResult | null> {
  const key = serverKey();
  if (!key) {
    console.warn("[maps] GOOGLE_MAPS_SERVER_API_KEY not set — skipping geocode");
    return null;
  }

  try {
    const url = `${GEOCODE_URL}?components=postal_code:${encodeURIComponent(
      pincode
    )}|country:IN&key=${key}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      console.warn(`[maps] geocode HTTP ${res.status} for ${pincode}`);
      return null;
    }

    const data = (await res.json()) as {
      status: string;
      results?: Array<{
        geometry: { location: { lat: number; lng: number } };
        address_components: GoogleComponent[];
      }>;
    };

    if (data.status !== "OK" || !data.results?.length) {
      console.warn(`[maps] geocode status ${data.status} for ${pincode}`);
      return null;
    }

    const top = data.results[0];
    return {
      lat: top.geometry.location.lat,
      lng: top.geometry.location.lng,
      city:
        pickComponent(top.address_components, "locality") ??
        pickComponent(top.address_components, "administrative_area_level_3"),
      state: pickComponent(top.address_components, "administrative_area_level_1"),
    };
  } catch (error) {
    console.warn("[maps] geocode failed", error);
    return null;
  }
}

/**
 * Driving time in minutes between two points.
 * Cached in-process: a warehouse does not move and a pincode centroid does
 * not either, so the same pair is billed once per server lifetime.
 */
const travelCache = new Map<string, number>();

export async function travelMinutes(
  origin: LatLng,
  destination: LatLng
): Promise<number | null> {
  const key = serverKey();
  if (!key) return null;

  const cacheKey = `${origin.lat},${origin.lng}|${destination.lat},${destination.lng}`;
  const cached = travelCache.get(cacheKey);
  if (cached !== undefined) return cached;

  try {
    const url =
      `${DISTANCE_URL}?origins=${origin.lat},${origin.lng}` +
      `&destinations=${destination.lat},${destination.lng}` +
      `&mode=driving&key=${key}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      console.warn(`[maps] distance HTTP ${res.status}`);
      return null;
    }

    const data = (await res.json()) as {
      status: string;
      rows?: Array<{
        elements: Array<{ status: string; duration?: { value: number } }>;
      }>;
    };

    const element = data.rows?.[0]?.elements?.[0];
    if (data.status !== "OK" || element?.status !== "OK" || !element.duration) {
      console.warn(`[maps] distance status ${data.status}/${element?.status}`);
      return null;
    }

    const minutes = Math.round(element.duration.value / 60);
    travelCache.set(cacheKey, minutes);
    return minutes;
  } catch (error) {
    console.warn("[maps] distance failed", error);
    return null;
  }
}
```

- [ ] **Step 2: Document the env vars**

Append to `.env.example`:

```
# Google Maps
# Server key: restrict by IP. Scope to Geocoding + Distance Matrix only.
GOOGLE_MAPS_SERVER_API_KEY=""
# Browser key: restrict by HTTP referrer. Not consumed yet — reserved for
# Places Autocomplete on the address form in a later slice.
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=""
```

- [ ] **Step 3: Typecheck**

```bash
bunx tsc --noEmit
```

Expected: clean.

- [ ] **Step 4: Verify degradation with no key**

Temporarily comment out `GOOGLE_MAPS_SERVER_API_KEY` in `.env`, then in a scratch route or `bun repl`, confirm `geocodePincode("825301")` resolves to `null` and logs a warning rather than throwing. Restore the key afterwards.

Expected: `null`, one warning line, no exception.

- [ ] **Step 5: Commit**

```bash
git add lib/maps.ts .env.example
git commit -m "$(printf 'feat: add server-side Google Maps client\n\nGeocoding and Distance Matrix over REST with the server key. Every call\nreturns null on failure so a Maps outage degrades to pincode-only\nmatching instead of breaking product pages. Travel times are cached\nin-process per coordinate pair.\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

## Task 3: Location resolution and the location cookie

**Files:**
- Create: `lib/location.ts`
- Create: `lib/actions/location.ts`

**Interfaces:**
- Consumes: `cellForPoint`, `DEFAULT_H3_RESOLUTION` (Task 1); `geocodePincode` (Task 2)
- Produces:
  - `LOCATION_COOKIE = "pn_location"`
  - `type ResolvedLocation = { pincode: string; lat?: number; lng?: number; zoneId?: string; source: "cookie" | "address" }`
  - `resolveCustomerLocation(): Promise<ResolvedLocation | null>`
  - `resolveServiceZone(pincode: string, lat?: number, lng?: number): Promise<ServiceZone | null>`
  - `getPincodeGeo(pincode: string): Promise<PincodeGeo | null>`
  - Server actions `setLocation(pincode: string)`, `clearLocation()`

- [ ] **Step 1: Write `lib/location.ts`**

```ts
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { geocodePincode } from "@/lib/maps";
import { cellForPoint, DEFAULT_H3_RESOLUTION } from "@/lib/h3";
import type { ServiceZone, PincodeGeo } from "@/generated/prisma/client";

export const LOCATION_COOKIE = "pn_location";

export type ResolvedLocation = {
  pincode: string;
  lat?: number;
  lng?: number;
  zoneId?: string;
  source: "cookie" | "address";
};

export type LocationCookieValue = {
  pincode: string;
  lat?: number;
  lng?: number;
  zoneId?: string;
};

export function isValidPincode(pincode: string): boolean {
  return /^[1-9][0-9]{5}$/.test(pincode);
}

/** Read and parse the location cookie. Malformed values are ignored, not thrown. */
export async function readLocationCookie(): Promise<LocationCookieValue | null> {
  const store = await cookies();
  const raw = store.get(LOCATION_COOKIE)?.value;
  if (!raw) return null;

  try {
    const parsed = JSON.parse(decodeURIComponent(raw)) as LocationCookieValue;
    if (!parsed?.pincode || !isValidPincode(parsed.pincode)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Where is this visitor?
 * Cookie first (works logged-out), then the user's default address.
 * Null means "we do not know" — callers prompt for a pincode.
 */
export async function resolveCustomerLocation(): Promise<ResolvedLocation | null> {
  const cookie = await readLocationCookie();
  if (cookie) {
    return { ...cookie, source: "cookie" };
  }

  const session = await auth();
  if (!session?.user?.id) return null;

  const address = await prisma.address.findFirst({
    where: { userId: session.user.id, isDefault: true },
  });
  if (!address?.pincode) return null;

  return {
    pincode: address.pincode,
    lat: address.latitude ?? undefined,
    lng: address.longitude ?? undefined,
    source: "address",
  };
}

/**
 * Geocode a pincode once, ever. Subsequent lookups hit PincodeGeo.
 * Returns null if Maps is unavailable — callers fall back to pincode matching.
 */
export async function getPincodeGeo(pincode: string): Promise<PincodeGeo | null> {
  const cached = await prisma.pincodeGeo.findUnique({ where: { pincode } });
  if (cached) return cached;

  const geo = await geocodePincode(pincode);
  if (!geo) return null;

  return prisma.pincodeGeo.create({
    data: {
      pincode,
      lat: geo.lat,
      lng: geo.lng,
      h3Cell: cellForPoint(geo.lat, geo.lng, DEFAULT_H3_RESOLUTION),
      city: geo.city,
      state: geo.state,
    },
  });
}

/** Great-circle distance in km. */
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Find the active service zone covering a location.
 *
 * Three steps, cheapest first:
 *   1. exact pincode membership — no Maps call, covers every seeded zone
 *   2. H3 cell membership — precise, handles irregular coverage
 *   3. radius fallback — only for zones with no generated coverage yet
 *
 * When several zones match, the one whose fulfilment location is nearest
 * wins. Deterministic, and it favours the faster delivery.
 */
export async function resolveServiceZone(
  pincode: string,
  lat?: number,
  lng?: number
): Promise<ServiceZone | null> {
  // 1 — exact pincode
  const byPincode = await prisma.serviceZone.findFirst({
    where: { pincodes: { has: pincode }, isActive: true },
  });
  if (byPincode) return byPincode;

  // Resolve coordinates for steps 2 and 3.
  let point: { lat: number; lng: number } | null =
    lat !== undefined && lng !== undefined ? { lat, lng } : null;
  if (!point) {
    const geo = await getPincodeGeo(pincode);
    if (geo) point = { lat: geo.lat, lng: geo.lng };
  }
  if (!point) return null; // Maps unavailable — pincode matching was our only option

  // 2 — H3 cell membership
  const cell = cellForPoint(point.lat, point.lng, DEFAULT_H3_RESOLUTION);
  const byCell = await prisma.serviceZone.findMany({
    where: { h3Cells: { has: cell }, isActive: true },
    include: { fulfilmentLocation: true },
  });
  if (byCell.length > 0) return nearestZone(byCell, point);

  // 3 — radius fallback, only for zones without generated coverage
  const uncovered = await prisma.serviceZone.findMany({
    where: { isActive: true, h3Cells: { isEmpty: true } },
    include: { fulfilmentLocation: true },
  });

  const inRadius = uncovered.filter((zone) => {
    const originLat = zone.centerLat ?? zone.fulfilmentLocation?.latitude;
    const originLng = zone.centerLng ?? zone.fulfilmentLocation?.longitude;
    if (originLat == null || originLng == null || zone.radius == null) return false;
    return haversineKm({ lat: originLat, lng: originLng }, point) <= zone.radius;
  });

  return inRadius.length > 0 ? nearestZone(inRadius, point) : null;
}

type ZoneWithLocation = ServiceZone & {
  fulfilmentLocation: { latitude: number | null; longitude: number | null } | null;
};

function nearestZone(
  zones: ZoneWithLocation[],
  point: { lat: number; lng: number }
): ServiceZone {
  if (zones.length === 1) return zones[0];

  return zones.reduce((best, zone) => {
    const bestOrigin = zoneOrigin(best);
    const zoneOriginPoint = zoneOrigin(zone);
    if (!zoneOriginPoint) return best;
    if (!bestOrigin) return zone;
    return haversineKm(zoneOriginPoint, point) < haversineKm(bestOrigin, point)
      ? zone
      : best;
  });
}

function zoneOrigin(zone: ZoneWithLocation): { lat: number; lng: number } | null {
  const lat = zone.centerLat ?? zone.fulfilmentLocation?.latitude;
  const lng = zone.centerLng ?? zone.fulfilmentLocation?.longitude;
  return lat != null && lng != null ? { lat, lng } : null;
}
```

- [ ] **Step 2: Write `lib/actions/location.ts`**

Next.js 16 forbids `cookies().set()` during Server Component render — verified in `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/cookies.md`. A Server Function is the only legal writer.

```ts
"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import {
  LOCATION_COOKIE,
  isValidPincode,
  getPincodeGeo,
  resolveServiceZone,
} from "@/lib/location";

const NINETY_DAYS = 60 * 60 * 24 * 90;

export type SetLocationResult =
  | { ok: true; pincode: string; zoneName: string | null }
  | { ok: false; error: string };

/**
 * Store the visitor's pincode and the zone it resolves to.
 * Deliberately not httpOnly: a pincode is not a secret, and the checker
 * prefills from it without a server roundtrip.
 */
export async function setLocation(pincode: string): Promise<SetLocationResult> {
  const trimmed = pincode.trim();
  if (!isValidPincode(trimmed)) {
    return { ok: false, error: "Enter a valid 6-digit pincode" };
  }

  const geo = await getPincodeGeo(trimmed);
  const zone = await resolveServiceZone(
    trimmed,
    geo?.lat ?? undefined,
    geo?.lng ?? undefined
  );

  const store = await cookies();
  store.set(
    LOCATION_COOKIE,
    encodeURIComponent(
      JSON.stringify({
        pincode: trimmed,
        lat: geo?.lat,
        lng: geo?.lng,
        zoneId: zone?.id,
      })
    ),
    {
      maxAge: NINETY_DAYS,
      sameSite: "lax",
      path: "/",
      httpOnly: false,
    }
  );

  revalidatePath("/", "layout");
  return { ok: true, pincode: trimmed, zoneName: zone?.name ?? null };
}

export async function clearLocation(): Promise<void> {
  const store = await cookies();
  store.delete(LOCATION_COOKIE);
  revalidatePath("/", "layout");
}
```

- [ ] **Step 3: Typecheck**

```bash
bunx tsc --noEmit
```

Expected: clean. If `zone.radius` or `fulfilmentLocation.latitude` errors as possibly-null, the null guards above are the fix — do not cast.

- [ ] **Step 4: Commit**

```bash
git add lib/location.ts lib/actions/location.ts
git commit -m "$(printf 'feat: add location resolution and location cookie\n\nOne resolution path for the whole app: pn_location cookie first so\nlogged-out visitors have a location, then the user default address.\nZone matching goes exact pincode, then H3 cell, then radius fallback for\nzones without generated coverage. Nearest fulfilment location breaks ties.\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

## Task 4: Delivery availability and ETA

**Files:**
- Create: `lib/delivery-availability.ts`
- Modify: `lib/constants.ts` (ETA constants)

**Interfaces:**
- Consumes: `resolveServiceZone`, `getPincodeGeo` (Task 3); `travelMinutes` (Task 2); `calculateDelivery`, `toPaise`, `toRupees`, `decimalToPaise` from `@/lib/commerce`
- Produces:
  - `type ModeAvailability`
  - `type DeliveryAvailability`
  - `checkDeliveryAvailability(productId: string, pincode: string): Promise<DeliveryAvailability>`
  - `isWithinOperatingHours(hours: string | null, now?: Date): boolean`

- [ ] **Step 1: Add ETA constants to `lib/constants.ts`**

Append:

```ts
/**
 * Quick ETA components, in minutes unless named otherwise.
 * Features_V2 §60: picking + packing + rider assignment + travel + buffer.
 * These live here so they are one edit from becoming admin settings.
 */
export const QUICK_ETA = {
  PICK_SECONDS_PER_ITEM: 45,
  PACK_MINUTES: 4,
  RIDER_ASSIGN_MINUTES: 6,
  BUFFER_MINUTES: 8,
  /** Used when Distance Matrix is unavailable. Presented as an estimate. */
  FALLBACK_TRAVEL_MINUTES: 15,
} as const;

/** Standard delivery day range when no service zone matched. */
export const STANDARD_ETA_DAYS = { MIN: 3, MAX: 6 } as const;

export const DELIVERY_TIMEZONE = "Asia/Kolkata";
```

- [ ] **Step 2: Write `lib/delivery-availability.ts`**

```ts
import { prisma } from "@/lib/prisma";
import { resolveServiceZone, getPincodeGeo, isValidPincode } from "@/lib/location";
import { travelMinutes } from "@/lib/maps";
import { calculateDelivery, decimalToPaise, toRupees } from "@/lib/commerce";
import type { CommerceContext } from "@/lib/commerce";
import { QUICK_ETA, STANDARD_ETA_DAYS, DELIVERY_TIMEZONE } from "@/lib/constants";
import type { ServiceZone } from "@/generated/prisma/client";

export type ModeAvailability =
  | {
      available: true;
      eta: string;
      etaMinutes?: number;
      etaDays?: [number, number];
      fee: number;
      freeAbove: number | null;
      estimated?: boolean;
    }
  | { available: false; reason: string };

export type DeliveryAvailability = {
  zone: { id: string; name: string } | null;
  standard: ModeAvailability;
  quick: ModeAvailability;
};

/**
 * Parse "9:00 AM - 7:00 PM" and decide whether `now` falls inside it,
 * evaluated in IST regardless of where the server runs.
 * An unparseable or absent value means "always open" — an operator who has
 * not set hours should not have Quick silently switched off.
 */
export function isWithinOperatingHours(
  hours: string | null,
  now: Date = new Date()
): boolean {
  if (!hours) return true;

  const match = hours.match(
    /(\d{1,2}):(\d{2})\s*(AM|PM)\s*[-–]\s*(\d{1,2}):(\d{2})\s*(AM|PM)/i
  );
  if (!match) return true;

  const to24 = (hour: string, meridiem: string): number => {
    let h = Number(hour) % 12;
    if (meridiem.toUpperCase() === "PM") h += 12;
    return h;
  };

  const openMinutes = to24(match[1], match[3]) * 60 + Number(match[2]);
  const closeMinutes = to24(match[4], match[6]) * 60 + Number(match[5]);

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: DELIVERY_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  const nowMinutes = hour * 60 + minute;

  return closeMinutes > openMinutes
    ? nowMinutes >= openMinutes && nowMinutes < closeMinutes
    : nowMinutes >= openMinutes || nowMinutes < closeMinutes; // window crosses midnight
}

function roundToFive(minutes: number): number {
  return Math.ceil(minutes / 5) * 5;
}

/**
 * Quick ETA. Travel time comes from Distance Matrix; when that is
 * unavailable the result is flagged `estimated` so the UI can say so rather
 * than presenting a fabricated precise figure (Design_System_Guide §13).
 */
async function quickEta(
  zone: ServiceZone & {
    fulfilmentLocation: { latitude: number | null; longitude: number | null } | null;
  },
  customer: { lat: number; lng: number } | null,
  itemCount: number
): Promise<{ minutes: number; label: string; estimated: boolean }> {
  const base =
    (itemCount * QUICK_ETA.PICK_SECONDS_PER_ITEM) / 60 +
    QUICK_ETA.PACK_MINUTES +
    QUICK_ETA.RIDER_ASSIGN_MINUTES +
    QUICK_ETA.BUFFER_MINUTES;

  const origin =
    zone.fulfilmentLocation?.latitude != null &&
    zone.fulfilmentLocation?.longitude != null
      ? { lat: zone.fulfilmentLocation.latitude, lng: zone.fulfilmentLocation.longitude }
      : null;

  let travel: number | null = null;
  if (origin && customer) {
    travel = await travelMinutes(origin, customer);
  }

  const estimated = travel === null;
  const total = roundToFive(base + (travel ?? QUICK_ETA.FALLBACK_TRAVEL_MINUTES));

  return {
    minutes: total,
    label: estimated ? `about ${total}–${total + 15} min` : `${total}–${total + 5} min`,
    estimated,
  };
}

/**
 * Delivery fee for a single product, from the same DELIVERY_RULE engine the
 * cart uses. Reading ServiceZone.deliveryFee directly would create a second
 * fee code path that drifts from the rules admins actually edit.
 */
async function feeForMode(
  mode: "STANDARD" | "QUICK",
  zone: ServiceZone | null,
  pincode: string,
  unitPricePaise: number
): Promise<{ fee: number; freeAbove: number | null }> {
  const context: CommerceContext = {
    cart: {
      items: [],
      subtotal: unitPricePaise,
      totalQuantity: 1,
      commerceMode: mode,
    },
    location: {
      pincode,
      city: zone?.city,
      region: zone?.region ?? undefined,
      serviceZoneId: zone?.id,
      fulfilmentLocationId: zone?.fulfilmentLocationId ?? undefined,
    },
    commerceMode: mode,
    dateTime: new Date(),
  };

  const result = await calculateDelivery(context, unitPricePaise);

  return {
    fee: toRupees(result.finalDeliveryFee),
    freeAbove:
      result.freeDeliveryThreshold !== undefined
        ? toRupees(result.freeDeliveryThreshold)
        : null,
  };
}

/**
 * Can this product reach this pincode, in which mode, how fast, at what fee?
 */
export async function checkDeliveryAvailability(
  productId: string,
  pincode: string
): Promise<DeliveryAvailability> {
  if (!isValidPincode(pincode)) {
    const reason = "Enter a valid 6-digit pincode";
    return {
      zone: null,
      standard: { available: false, reason },
      quick: { available: false, reason },
    };
  }

  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: {
      id: true,
      standardEnabled: true,
      quickEnabled: true,
      variants: { where: { isActive: true }, select: { id: true, price: true } },
    },
  });

  if (!product || product.variants.length === 0) {
    const reason = "This product is not currently available";
    return {
      zone: null,
      standard: { available: false, reason },
      quick: { available: false, reason },
    };
  }

  const variantIds = product.variants.map((v) => v.id);
  const unitPricePaise = decimalToPaise(product.variants[0].price);

  const geo = await getPincodeGeo(pincode);
  const zoneMatch = await resolveServiceZone(
    pincode,
    geo?.lat ?? undefined,
    geo?.lng ?? undefined
  );

  const zone = zoneMatch
    ? await prisma.serviceZone.findUnique({
        where: { id: zoneMatch.id },
        include: {
          fulfilmentLocation: {
            select: { id: true, latitude: true, longitude: true },
          },
        },
      })
    : null;

  // ─── Standard ───────────────────────────────
  let standard: ModeAvailability;
  if (!product.standardEnabled) {
    standard = { available: false, reason: "Not available for standard delivery" };
  } else {
    const anyStock = await prisma.inventory.aggregate({
      where: { variantId: { in: variantIds } },
      _sum: { available: true },
    });

    if ((anyStock._sum.available ?? 0) <= 0) {
      standard = { available: false, reason: "Out of stock" };
    } else {
      const { fee, freeAbove } = await feeForMode("STANDARD", zone, pincode, unitPricePaise);
      const min = zone?.standardEtaDaysMin ?? STANDARD_ETA_DAYS.MIN;
      const max = zone?.standardEtaDaysMax ?? STANDARD_ETA_DAYS.MAX;
      standard = {
        available: true,
        eta: `${min}–${max} days`,
        etaDays: [min, max],
        fee,
        freeAbove,
      };
    }
  }

  // ─── Quick ──────────────────────────────────
  let quick: ModeAvailability;
  if (!product.quickEnabled) {
    quick = { available: false, reason: "Not available for Quick delivery" };
  } else if (!zone) {
    quick = { available: false, reason: "Quick isn't live in your area yet" };
  } else if (!zone.quickEnabled) {
    quick = { available: false, reason: "Quick isn't live in your area yet" };
  } else if (!zone.fulfilmentLocationId) {
    quick = { available: false, reason: "Quick isn't live in your area yet" };
  } else if (!isWithinOperatingHours(zone.operatingHours)) {
    quick = {
      available: false,
      reason: `Quick delivers ${zone.operatingHours}`,
    };
  } else {
    const localStock = await prisma.inventory.aggregate({
      where: {
        variantId: { in: variantIds },
        fulfilmentLocationId: zone.fulfilmentLocationId,
      },
      _sum: { available: true },
    });

    if ((localStock._sum.available ?? 0) <= 0) {
      quick = { available: false, reason: "Out of stock near you" };
    } else {
      const customerPoint = geo ? { lat: geo.lat, lng: geo.lng } : null;
      const eta = await quickEta(zone, customerPoint, 1);
      const { fee, freeAbove } = await feeForMode("QUICK", zone, pincode, unitPricePaise);
      quick = {
        available: true,
        eta: eta.label,
        etaMinutes: eta.minutes,
        fee,
        freeAbove,
        estimated: eta.estimated,
      };
    }
  }

  return {
    zone: zone ? { id: zone.id, name: zone.name } : null,
    standard,
    quick,
  };
}
```

- [ ] **Step 3: Typecheck**

```bash
bunx tsc --noEmit
```

Expected: clean. If `CommerceContext` rejects the object, compare against the interface in `lib/commerce/types.ts:128` — `user` and `couponCode` are optional and deliberately omitted here.

- [ ] **Step 4: Commit**

```bash
git add lib/delivery-availability.ts lib/constants.ts
git commit -m "$(printf 'feat: add delivery availability and Quick ETA\n\ncheckDeliveryAvailability answers availability, ETA and fee per product\nper pincode. Quick has four gates (product flag, zone flag, local stock,\noperating hours) and each failure returns its own reason instead of a bare\nunavailable. Fees come from the existing DELIVERY_RULE engine so the PDP\nand the cart cannot disagree. ETA falls back to a labelled estimate when\nDistance Matrix is unavailable.\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

## Task 5: Wire the commerce context and fix two delivery-engine bugs

**Files:**
- Modify: `lib/actions/commerce.ts:48-57` and the `location` block around `:100-110`
- Modify: `lib/commerce/delivery.ts:11` and `:57-79`

**Interfaces:**
- Consumes: `resolveCustomerLocation`, `resolveServiceZone` (Task 3)
- Produces: no new exports — behaviour change only

- [ ] **Step 1: Replace the inline zone lookup in `buildCommerceContext()`**

In `lib/actions/commerce.ts`, add the import:

```ts
import { resolveCustomerLocation, resolveServiceZone } from "@/lib/location";
```

Replace this block (currently lines 48–57):

```ts
  const defaultAddress = await prisma.address.findFirst({
    where: { userId: session.user.id, isDefault: true },
  });

  let serviceZone = null;
  if (defaultAddress?.pincode) {
    serviceZone = await prisma.serviceZone.findFirst({
      where: { pincodes: { has: defaultAddress.pincode }, isActive: true },
    });
  }
```

with:

```ts
  const resolved = await resolveCustomerLocation();
  const serviceZone = resolved
    ? await resolveServiceZone(resolved.pincode, resolved.lat, resolved.lng)
    : null;
```

- [ ] **Step 2: Update the `location` block of the returned context**

Replace the `location: defaultAddress ? { ... } : undefined` block with:

```ts
    location: resolved
      ? {
          city: serviceZone?.city,
          region: serviceZone?.region ?? undefined,
          pincode: resolved.pincode,
          serviceZoneId: serviceZone?.id,
          fulfilmentLocationId: serviceZone?.fulfilmentLocationId ?? undefined,
          latitude: resolved.lat,
          longitude: resolved.lng,
        }
      : undefined,
```

City now comes from the resolved zone rather than the address, so an anonymous visitor with only a cookie still gets city-scoped rules evaluated.

- [ ] **Step 3: Fix the hardcoded default delivery fee**

In `lib/commerce/delivery.ts`, replace line 11:

```ts
const DEFAULT_DELIVERY_FEE_PAISE = toPaise(49);
```

with a fallback constant plus a lookup, and change the start of `calculateDelivery` to use it:

```ts
/** Last-resort fee when no global DELIVERY_RULE exists. Logged when hit. */
const FALLBACK_DELIVERY_FEE_PAISE = toPaise(49);

/**
 * The base fee before any rule fires: an ACTIVE, unscoped SET_DELIVERY_FEE
 * rule acts as the configurable global default.
 */
async function resolveBaseDeliveryFee(context: CommerceContext): Promise<number> {
  const globalRule = await prisma.commerceRule.findFirst({
    where: {
      type: "DELIVERY_RULE",
      status: "ACTIVE",
      scopes: { none: {} },
      OR: [
        { commerceMode: null },
        { commerceMode: "BOTH" },
        { commerceMode: context.commerceMode },
      ],
    },
    orderBy: { priority: "asc" },
  });

  const action = globalRule?.actions as { type?: string; value?: number } | undefined;
  if (action?.type === "SET_DELIVERY_FEE" && typeof action.value === "number") {
    return toPaise(action.value);
  }

  console.warn(
    "[delivery] no global DELIVERY_RULE found — falling back to the built-in default fee"
  );
  return FALLBACK_DELIVERY_FEE_PAISE;
}
```

Add `import { prisma } from "@/lib/prisma";` at the top, and inside `calculateDelivery` change:

```ts
  let baseDeliveryFee = DEFAULT_DELIVERY_FEE_PAISE;
```

to:

```ts
  const baseDeliveryFee = await resolveBaseDeliveryFee(context);
```

- [ ] **Step 4: Fix the wrong-zone free-delivery threshold**

`loadCandidateRules` filters by type, status and commerce mode but **not** by scope — scope is applied later in `resolveRules`. So the current threshold scan can pick a rule scoped to a different zone and quote its threshold to the wrong customer.

`lib/commerce/delivery.ts:7` already imports from `./loader`. Extend that line rather than adding a second import:

```ts
import { loadCandidateRules, matchesScope } from "./loader";
```

Replace the threshold block (currently lines 57–79) with:

```ts
  if (!freeDelivery) {
    // Only rules whose scope matches this context may set the threshold —
    // otherwise a Ranchi rule can quote its threshold to a Hazaribagh customer.
    const thresholds = candidates
      .filter((r) => !applied.some((a) => a.ruleId === r.id))
      .filter((r) => matchesScope(r, context))
      .map((r) => {
        const action = r.actions as { type?: string };
        if (action?.type !== "FREE_DELIVERY" && action?.type !== "REMOVE_DELIVERY_FEE") {
          return null;
        }
        const conditions = r.conditions as {
          rules?: Array<{ field?: string; value?: unknown }>;
        };
        const subtotalCondition = conditions?.rules?.find(
          (c) => c.field === "cart.subtotal" || c.field === "cart.total"
        );
        if (!subtotalCondition) return null;
        const threshold = toPaise(Number(subtotalCondition.value));
        return Number.isFinite(threshold) ? threshold : null;
      })
      .filter((t): t is number => t !== null);

    if (thresholds.length > 0) {
      // The lowest reachable threshold is the one worth telling the customer about.
      const threshold = Math.min(...thresholds);
      freeDeliveryThreshold = threshold;
      if (subtotalPaise < threshold) {
        amountToFreeDelivery = threshold - subtotalPaise;
      }
    }
  }
```

- [ ] **Step 5: Typecheck**

```bash
bunx tsc --noEmit
```

Expected: clean.

- [ ] **Step 6: Verify the cart still prices correctly**

```bash
bun dev
```

Sign in, add a product to the cart, open `/cart`.

Expected: subtotal, delivery fee and any "add ₹X more for free delivery" message all render as before. The seeded "Standard Free Delivery 499" rule should quote ₹499, not another zone's threshold. Nothing should 500.

- [ ] **Step 7: Commit**

```bash
git add lib/actions/commerce.ts lib/commerce/delivery.ts
git commit -m "$(printf 'fix: single location path in commerce context, two delivery bugs\n\nbuildCommerceContext now resolves location through lib/location, so an\nanonymous visitor cookie pincode reaches the rule engine and H3/radius\nfallback applies to cart and checkout, not just the PDP.\n\nAlso fixes two bugs in the delivery engine:\n- the base fee was hardcoded at 49 despite the nothing-hardcoded rule; an\n  unscoped DELIVERY_RULE is now the configurable default\n- free-delivery threshold detection ignored scope, so a zone-scoped rule\n  could quote its threshold to a customer in a different zone\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

## Task 6: Customer UI — pincode checker, header promise, location-aware Quick badge

**Files:**
- Create: `components/customer/pincode-checker.tsx`
- Create: `components/customer/delivery-promise.tsx`
- Modify: `app/(customer)/shop/[slug]/page.tsx`
- Modify: `app/(customer)/layout.tsx`
- Modify: `components/customer/product-card.tsx`
- Modify: `app/(customer)/shop/page.tsx` and `app/(customer)/page.tsx` (batched availability for grids)

**Interfaces:**
- Consumes: `checkDeliveryAvailability` (Task 4), `setLocation` (Task 3), `resolveCustomerLocation`/`resolveServiceZone` (Task 3)
- Produces:
  - `<PincodeChecker productId={string} initialPincode={string | undefined} />`
  - `<DeliveryPromise />`
  - `ProductCard` gains an optional `quickAvailable?: boolean` prop

- [ ] **Step 1: Write `components/customer/pincode-checker.tsx`**

```tsx
"use client";

import { useState, useTransition } from "react";
import { MapPin, Check, X, Truck, Zap } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { setLocation, checkDeliveryAvailabilityAction } from "@/lib/actions/location";
import type { DeliveryAvailability, ModeAvailability } from "@/lib/delivery-availability";

function ModeRow({
  icon,
  label,
  mode,
}: {
  icon: React.ReactNode;
  label: string;
  mode: ModeAvailability;
}) {
  return (
    <div className="flex items-start gap-3 py-2">
      <span className="mt-0.5 text-muted-foreground">{icon}</span>
      <div className="flex-1">
        <div className="flex items-center gap-1.5 text-sm font-medium">
          {label}
          {mode.available ? (
            <Check className="size-4 text-primary" aria-hidden />
          ) : (
            <X className="size-4 text-muted-foreground" aria-hidden />
          )}
          <span className="sr-only">
            {mode.available ? "available" : "unavailable"}
          </span>
        </div>
        {mode.available ? (
          <p className="text-sm text-muted-foreground">
            {mode.eta} · {mode.fee === 0 ? "Free delivery" : `₹${mode.fee}`}
            {mode.freeAbove !== null && mode.fee > 0
              ? ` · free above ₹${mode.freeAbove}`
              : ""}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">{mode.reason}</p>
        )}
      </div>
    </div>
  );
}

export function PincodeChecker({
  productId,
  initialPincode,
}: {
  productId: string;
  initialPincode?: string;
}) {
  const [pincode, setPincode] = useState(initialPincode ?? "");
  const [result, setResult] = useState<DeliveryAvailability | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function check() {
    setError(null);
    startTransition(async () => {
      const saved = await setLocation(pincode);
      if (!saved.ok) {
        setError(saved.error);
        setResult(null);
        return;
      }
      setResult(await checkDeliveryAvailabilityAction(productId, pincode));
    });
  }

  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2 text-sm font-medium">
        <MapPin className="size-4" aria-hidden />
        Check delivery
      </div>

      <div className="mt-3 flex gap-2">
        <Input
          inputMode="numeric"
          maxLength={6}
          placeholder="Enter pincode"
          value={pincode}
          onChange={(e) => setPincode(e.target.value.replace(/\D/g, ""))}
          aria-label="Delivery pincode"
        />
        <Button onClick={check} disabled={pending || pincode.length !== 6}>
          {pending ? "Checking…" : "Check"}
        </Button>
      </div>

      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}

      {result && (
        <div className="mt-3 divide-y">
          <ModeRow
            icon={<Truck className="size-4" />}
            label="Standard delivery"
            mode={result.standard}
          />
          <ModeRow
            icon={<Zap className="size-4" />}
            label="Peace Quick"
            mode={result.quick}
          />
          {result.zone && (
            <p className="pt-2 text-xs text-muted-foreground">
              Serving {result.zone.name}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Add the availability server action**

A client component cannot import `lib/delivery-availability.ts` directly (it touches Prisma). Append to `lib/actions/location.ts`:

```ts
import { checkDeliveryAvailability } from "@/lib/delivery-availability";
import type { DeliveryAvailability } from "@/lib/delivery-availability";

export async function checkDeliveryAvailabilityAction(
  productId: string,
  pincode: string
): Promise<DeliveryAvailability> {
  return checkDeliveryAvailability(productId, pincode);
}
```

- [ ] **Step 3: Write `components/customer/delivery-promise.tsx`**

Server component — it reads the cookie directly, so there is no client-side flash.

```tsx
import Link from "next/link";
import { MapPin } from "lucide-react";
import { resolveCustomerLocation, resolveServiceZone } from "@/lib/location";

export async function DeliveryPromise() {
  const location = await resolveCustomerLocation();

  if (!location) {
    return (
      <Link
        href="/shop"
        className="hidden items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground sm:flex"
      >
        <MapPin className="size-4" aria-hidden />
        Set your pincode
      </Link>
    );
  }

  const zone = await resolveServiceZone(location.pincode, location.lat, location.lng);

  return (
    <span className="hidden items-center gap-1.5 text-sm text-muted-foreground sm:flex">
      <MapPin className="size-4" aria-hidden />
      <span className="font-medium text-foreground">{location.pincode}</span>
      {zone?.quickEnabled && <span>· Quick available</span>}
    </span>
  );
}
```

- [ ] **Step 4: Mount both in their pages**

In `app/(customer)/layout.tsx`, add the import and place the chip in the header, after the `<nav>` block:

```tsx
import { DeliveryPromise } from "@/components/customer/delivery-promise";
```

```tsx
          <DeliveryPromise />
```

In `app/(customer)/shop/[slug]/page.tsx`, add the imports:

```tsx
import { PincodeChecker } from "@/components/customer/pincode-checker";
import { resolveCustomerLocation } from "@/lib/location";
```

Inside the component, after the product fetch:

```tsx
  const location = await resolveCustomerLocation();
```

and render the checker in the right-hand info column, directly beneath `<ProductActions />`:

```tsx
          <div className="mt-6">
            <PincodeChecker
              productId={product.id}
              initialPincode={location?.pincode}
            />
          </div>
```

- [ ] **Step 5: Make the Quick badge location-aware**

`components/customer/product-card.tsx` currently renders the Quick badge whenever `product.quickEnabled` — it is blind to where the visitor is, so it promises Quick to someone in a city with no zone.

Change the props interface to add:

```tsx
  /** Resolved for the visitor's location. Undefined means "location unknown". */
  quickAvailable?: boolean;
```

and change the badge condition from:

```tsx
            {product.quickEnabled && (
```

to:

```tsx
            {product.quickEnabled && quickAvailable && (
```

Destructure it in the signature: `export function ProductCard({ product, quickAvailable, className }: ProductCardProps) {`.

- [ ] **Step 6: Resolve grid availability in one query**

Per-card availability would issue one query per card. Resolve once per page instead.

In `app/(customer)/shop/page.tsx` and `app/(customer)/page.tsx`, add:

```tsx
import { resolveCustomerLocation, resolveServiceZone } from "@/lib/location";
```

Before the return, alongside the existing data fetches:

```tsx
  const location = await resolveCustomerLocation();
  const zone = location
    ? await resolveServiceZone(location.pincode, location.lat, location.lng)
    : null;
  const quickLive = Boolean(zone?.quickEnabled);
```

Then pass it to every `<ProductCard>`:

```tsx
                <ProductCard
                  key={product.id}
                  product={product}
                  quickAvailable={quickLive}
                />
```

This is a coarse signal — zone-level, not per-product stock. That is deliberate: a grid should not run a stock aggregate per card. The PDP checker gives the exact answer.

- [ ] **Step 7: Typecheck**

```bash
bunx tsc --noEmit
```

Expected: clean.

- [ ] **Step 8: Manual verification**

```bash
bun dev
```

Check each of these:

| Scenario | Expected |
|---|---|
| PDP, enter `825301` | Standard ✓ with day range and fee; Quick ✓ with a minute range; "Serving Hazaribagh Zone A" |
| PDP, enter `834001` | Standard ✓; Quick ✗ "Quick isn't live in your area yet" |
| PDP, enter `12345` | Check button stays disabled (needs 6 digits) |
| Header after checking | Shows `825301`, and "· Quick available" for a Quick zone |
| Shop grid after checking `825301` | Quick badges appear on quick-enabled products |
| Shop grid after checking `834001` | No Quick badges anywhere |
| Set a variant's inventory to 0 at the Hazaribagh location, recheck `825301` | Quick ✗ "Out of stock near you"; Standard still ✓ if stock exists elsewhere |
| Change the zone's `operatingHours` to a window that excludes now, recheck | Quick ✗ "Quick delivers &lt;hours&gt;" |
| Comment out `GOOGLE_MAPS_SERVER_API_KEY`, restart, recheck `825301` | Still resolves via exact-pincode match; Quick ETA reads "about N–N+15 min" |

- [ ] **Step 9: Commit**

```bash
git add components/customer/pincode-checker.tsx components/customer/delivery-promise.tsx components/customer/product-card.tsx lib/actions/location.ts "app/(customer)/layout.tsx" "app/(customer)/page.tsx" "app/(customer)/shop/page.tsx" "app/(customer)/shop/[slug]/page.tsx"
git commit -m "$(printf 'feat: pincode checker, header delivery promise, location-aware badges\n\nPDP gains a delivery checker showing both modes with a specific reason on\nfailure. The header shows the resolved pincode, satisfying the design\nguide requirement for delivery information in the nav.\n\nThe Quick badge on product cards was previously location-blind, promising\nQuick to visitors in cities with no service zone. It now requires a live\nQuick zone, resolved once per grid rather than per card.\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

## Task 7: `/admin/locations`

**Files:**
- Create: `app/(admin)/admin/locations/page.tsx`
- Create: `components/admin/regenerate-coverage-button.tsx`
- Modify: `lib/actions/inventory.ts` (add the coverage action)

**Interfaces:**
- Consumes: `getFulfilmentLocations`, `getServiceZones` (existing); `cellsCoveringDisk` (Task 1)
- Produces: `regenerateZoneCoverage(zoneId: string): Promise<{ ok: boolean; cells: number; error?: string }>`

- [ ] **Step 1: Add the coverage action to `lib/actions/inventory.ts`**

```ts
import { cellsCoveringDisk, DEFAULT_H3_RESOLUTION } from "@/lib/h3";

/**
 * Regenerate a zone's H3 coverage from its centre point and radius.
 * Approximate by construction — a map-drawing UI writing polygonToCells()
 * output into the same field is the eventual upgrade.
 */
export async function regenerateZoneCoverage(
  zoneId: string
): Promise<{ ok: boolean; cells: number; error?: string }> {
  const zone = await prisma.serviceZone.findUnique({
    where: { id: zoneId },
    include: { fulfilmentLocation: { select: { latitude: true, longitude: true } } },
  });
  if (!zone) return { ok: false, cells: 0, error: "Zone not found" };

  const lat = zone.centerLat ?? zone.fulfilmentLocation?.latitude;
  const lng = zone.centerLng ?? zone.fulfilmentLocation?.longitude;
  if (lat == null || lng == null) {
    return {
      ok: false,
      cells: 0,
      error: "Set a centre point, or link a fulfilment location with coordinates",
    };
  }
  if (zone.radius == null) {
    return { ok: false, cells: 0, error: "Set a radius for this zone" };
  }

  const cells = cellsCoveringDisk(lat, lng, zone.radius, DEFAULT_H3_RESOLUTION);

  await prisma.serviceZone.update({
    where: { id: zoneId },
    data: { h3Cells: cells, h3Resolution: DEFAULT_H3_RESOLUTION, centerLat: lat, centerLng: lng },
  });

  revalidatePath("/admin/locations");
  return { ok: true, cells: cells.length };
}
```

- [ ] **Step 2: Write `components/admin/regenerate-coverage-button.tsx`**

```tsx
"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { regenerateZoneCoverage } from "@/lib/actions/inventory";

export function RegenerateCoverageButton({ zoneId }: { zoneId: string }) {
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await regenerateZoneCoverage(zoneId);
          if (result.ok) {
            toast.success(`Coverage regenerated — ${result.cells} cells`);
          } else {
            toast.error(result.error ?? "Could not regenerate coverage");
          }
        })
      }
    >
      <RefreshCw data-icon="inline-start" />
      {pending ? "Working…" : "Regenerate"}
    </Button>
  );
}
```

- [ ] **Step 3: Write `app/(admin)/admin/locations/page.tsx`**

```tsx
export const dynamic = "force-dynamic";

import { getFulfilmentLocations, getServiceZones } from "@/lib/actions/inventory";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { RegenerateCoverageButton } from "@/components/admin/regenerate-coverage-button";

export default async function LocationsPage() {
  const [locations, zones] = await Promise.all([
    getFulfilmentLocations(),
    getServiceZones(),
  ]);

  return (
    <div className="space-y-6">
      <h2 className="font-display text-2xl font-semibold">Locations & Zones</h2>

      <Tabs defaultValue="locations">
        <TabsList>
          <TabsTrigger value="locations">
            Fulfilment Locations ({locations.length})
          </TabsTrigger>
          <TabsTrigger value="zones">Service Zones ({zones.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="locations">
          <Card>
            <CardContent className="pt-6">
              {locations.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No fulfilment locations yet
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>City</TableHead>
                      <TableHead>Pincode</TableHead>
                      <TableHead>Coordinates</TableHead>
                      <TableHead>SKUs stocked</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {locations.map((loc) => (
                      <TableRow key={loc.id}>
                        <TableCell className="font-medium">{loc.name}</TableCell>
                        <TableCell>
                          <Badge variant="secondary">{loc.type}</Badge>
                        </TableCell>
                        <TableCell>{loc.city}</TableCell>
                        <TableCell>{loc.pincode}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {loc.latitude != null && loc.longitude != null
                            ? `${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}`
                            : "Not set"}
                        </TableCell>
                        <TableCell>{loc._count.inventory}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="zones">
          <Card>
            <CardHeader>
              <CardTitle className="text-base font-medium">
                Coverage is generated from each zone&apos;s centre point and radius,
                so it is approximate. Regenerate after changing either.
              </CardTitle>
            </CardHeader>
            <CardContent>
              {zones.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No service zones yet
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Zone</TableHead>
                      <TableHead>City</TableHead>
                      <TableHead>Pincodes</TableHead>
                      <TableHead>Quick</TableHead>
                      <TableHead>Fee</TableHead>
                      <TableHead>Free above</TableHead>
                      <TableHead>Fulfilment</TableHead>
                      <TableHead>Coverage</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {zones.map((zone) => (
                      <TableRow key={zone.id}>
                        <TableCell className="font-medium">{zone.name}</TableCell>
                        <TableCell>{zone.city}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {zone.pincodes.join(", ") || "—"}
                        </TableCell>
                        <TableCell>
                          <Badge variant={zone.quickEnabled ? "default" : "secondary"}>
                            {zone.quickEnabled ? "Enabled" : "Off"}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {zone.deliveryFee != null ? `₹${Number(zone.deliveryFee)}` : "—"}
                        </TableCell>
                        <TableCell>
                          {zone.freeDeliveryAbove != null
                            ? `₹${Number(zone.freeDeliveryAbove)}`
                            : "—"}
                        </TableCell>
                        <TableCell className="text-sm">
                          {zone.fulfilmentLocation?.name ?? "Not linked"}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {zone.h3Cells.length > 0
                            ? `${zone.h3Cells.length} cells`
                            : "Not generated"}
                        </TableCell>
                        <TableCell>
                          <RegenerateCoverageButton zoneId={zone.id} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
```

- [ ] **Step 4: Typecheck**

```bash
bunx tsc --noEmit
```

Expected: clean.

- [ ] **Step 5: Manual verification**

Visit `/admin/locations`.

Expected: the sidebar "Locations" link resolves instead of 404ing. The Locations tab lists Peace Nursery — Hazaribagh with its coordinates and SKU count. The Zones tab shows Hazaribagh Zone A with a few hundred cells. Clicking Regenerate shows a success toast with a cell count in the same ballpark.

- [ ] **Step 6: Commit**

```bash
git add "app/(admin)/admin/locations/page.tsx" components/admin/regenerate-coverage-button.tsx lib/actions/inventory.ts
git commit -m "$(printf 'feat: add admin locations and service zones page\n\nFixes a sidebar link that pointed at a page which did not exist. Lists\nfulfilment locations and service zones, and adds coverage regeneration\nso an operator can author H3 coverage from a centre point and radius.\nThe page states that this coverage is approximate.\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

## Task 8: `/admin/stock`

**Files:**
- Create: `app/(admin)/admin/stock/page.tsx`
- Create: `components/admin/adjust-stock-dialog.tsx`

**Interfaces:**
- Consumes: `getInventory`, `adjustInventory`, `getFulfilmentLocations` (existing)
- Produces: `<AdjustStockDialog variantId={string} fulfilmentLocationId={string} available={number} label={string} />`

- [ ] **Step 1: Write `components/admin/adjust-stock-dialog.tsx`**

```tsx
"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adjustInventory } from "@/lib/actions/inventory";

export function AdjustStockDialog({
  variantId,
  fulfilmentLocationId,
  available,
  label,
}: {
  variantId: string;
  fulfilmentLocationId: string;
  available: number;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();

  function submit() {
    const adjustment = Number(delta);
    if (!Number.isInteger(adjustment) || adjustment === 0) {
      toast.error("Enter a non-zero whole number");
      return;
    }
    if (available + adjustment < 0) {
      toast.error(`Cannot reduce below zero — only ${available} available`);
      return;
    }

    startTransition(async () => {
      try {
        await adjustInventory(variantId, fulfilmentLocationId, adjustment, reason);
        toast.success(`Stock adjusted by ${adjustment > 0 ? "+" : ""}${adjustment}`);
        setOpen(false);
        setDelta("");
        setReason("");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Adjustment failed");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm">Adjust</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adjust stock</DialogTitle>
          <DialogDescription>
            {label} — {available} available
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="delta">Adjustment</Label>
            <Input
              id="delta"
              inputMode="numeric"
              placeholder="e.g. 10 to add, -3 to remove"
              value={delta}
              onChange={(e) => setDelta(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="reason">Reason</Label>
            <Input
              id="reason"
              placeholder="Restock, damage, recount…"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={pending}>
              {pending ? "Saving…" : "Apply"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 2: Write `app/(admin)/admin/stock/page.tsx`**

Low stock is flagged with an icon **and** text, never colour alone (Design_System_Guide §27).

```tsx
export const dynamic = "force-dynamic";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { getInventory, getFulfilmentLocations } from "@/lib/actions/inventory";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AdjustStockDialog } from "@/components/admin/adjust-stock-dialog";

export default async function StockPage(props: PageProps<"/admin/stock">) {
  const searchParams = await props.searchParams;
  const locationId = (searchParams?.location as string) ?? undefined;

  const [inventory, locations] = await Promise.all([
    getInventory(locationId),
    getFulfilmentLocations(),
  ]);

  return (
    <div className="space-y-6">
      <h2 className="font-display text-2xl font-semibold">Stock</h2>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap gap-2">
            <Button variant={locationId ? "outline" : "default"} size="sm" asChild>
              <Link href="/admin/stock">All locations</Link>
            </Button>
            {locations.map((loc) => (
              <Button
                key={loc.id}
                variant={locationId === loc.id ? "default" : "outline"}
                size="sm"
                asChild
              >
                <Link href={`/admin/stock?location=${loc.id}`}>{loc.name}</Link>
              </Button>
            ))}
          </div>
        </CardHeader>

        <CardContent>
          {inventory.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No inventory records
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead>SKU</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead className="text-right">Available</TableHead>
                  <TableHead className="text-right">Reserved</TableHead>
                  <TableHead className="text-right">Damaged</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {inventory.map((row) => {
                  const low = row.available <= row.lowStockThreshold;
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">
                        {row.variant.product.name}
                        <span className="block text-xs text-muted-foreground">
                          {row.variant.name}
                        </span>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {row.variant.sku}
                      </TableCell>
                      <TableCell className="text-sm">
                        {row.fulfilmentLocation.name}
                      </TableCell>
                      <TableCell className="text-right">{row.available}</TableCell>
                      <TableCell className="text-right">{row.reserved}</TableCell>
                      <TableCell className="text-right">{row.damaged}</TableCell>
                      <TableCell>
                        {low ? (
                          <Badge variant="secondary" className="gap-1">
                            <AlertTriangle className="size-3" aria-hidden />
                            Low stock
                          </Badge>
                        ) : (
                          <span className="text-sm text-muted-foreground">OK</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <AdjustStockDialog
                          variantId={row.variantId}
                          fulfilmentLocationId={row.fulfilmentLocationId}
                          available={row.available}
                          label={`${row.variant.product.name} — ${row.variant.name}`}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 3: Make `adjustInventory` revalidate this page**

`lib/actions/inventory.ts` currently revalidates only `/admin/products`. Add alongside it:

```ts
  revalidatePath("/admin/stock");
```

- [ ] **Step 4: Typecheck**

```bash
bunx tsc --noEmit
```

Expected: clean. If `getInventory`'s return type lacks `variant.sku`, widen the `select` in `lib/actions/inventory.ts` to include it.

- [ ] **Step 5: Manual verification**

Visit `/admin/stock`.

Expected: the sidebar "Stock" link resolves. Rows list product, variant, SKU, location and the three counts. Location filter buttons narrow the list. Adjusting by `+5` shows a success toast and the row updates. Adjusting below zero is refused with the available count in the message. A variant at or below its threshold shows a "Low stock" badge with a warning icon.

- [ ] **Step 6: Commit**

```bash
git add "app/(admin)/admin/stock/page.tsx" components/admin/adjust-stock-dialog.tsx lib/actions/inventory.ts
git commit -m "$(printf 'feat: add admin stock page\n\nFixes a second broken sidebar link. Inventory per variant per location\nwith available, reserved and damaged counts, a location filter, and an\nadjust dialog that refuses to drive stock below zero. Low stock is\nflagged with an icon and text rather than colour alone.\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

## Task 9: `/admin/coupons`

**Files:**
- Create: `app/(admin)/admin/coupons/page.tsx`
- Create: `components/admin/coupon-dialog.tsx`

**Interfaces:**
- Consumes: `getCoupons`, `createCoupon`, `updateCoupon`, `deleteCoupon` (existing)
- Produces: `<CouponDialog />`, `<CouponRowActions coupon={...} />`

- [ ] **Step 1: Write `components/admin/coupon-dialog.tsx`**

```tsx
"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createCoupon, deleteCoupon, updateCoupon } from "@/lib/actions/coupons";

export function CouponDialog() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [type, setType] = useState("PERCENTAGE");
  const [value, setValue] = useState("");
  const [minCartValue, setMinCartValue] = useState("");
  const [maxDiscount, setMaxDiscount] = useState("");
  const [commerceMode, setCommerceMode] = useState("BOTH");
  const [pending, startTransition] = useTransition();

  function submit() {
    if (!code.trim()) {
      toast.error("Enter a coupon code");
      return;
    }
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      toast.error("Enter a discount value greater than zero");
      return;
    }

    startTransition(async () => {
      try {
        await createCoupon({
          code: code.trim(),
          type,
          value: numericValue,
          minCartValue: minCartValue ? Number(minCartValue) : undefined,
          maxDiscount: maxDiscount ? Number(maxDiscount) : undefined,
          commerceMode,
        });
        toast.success(`Coupon ${code.trim().toUpperCase()} created`);
        setOpen(false);
        setCode("");
        setValue("");
        setMinCartValue("");
        setMaxDiscount("");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not create coupon");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button>
            <Plus data-icon="inline-start" />
            New coupon
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create coupon</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="code">Code</Label>
            <Input
              id="code"
              placeholder="GREEN50"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Type</Label>
              <Select value={type} onValueChange={(v) => v && setType(v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PERCENTAGE">Percentage</SelectItem>
                  <SelectItem value="FLAT">Flat amount</SelectItem>
                  <SelectItem value="FREE_DELIVERY">Free delivery</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="value">Value</Label>
              <Input
                id="value"
                inputMode="decimal"
                placeholder={type === "PERCENTAGE" ? "10" : "100"}
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="minCart">Minimum cart (₹)</Label>
              <Input
                id="minCart"
                inputMode="decimal"
                value={minCartValue}
                onChange={(e) => setMinCartValue(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="maxDiscount">Maximum discount (₹)</Label>
              <Input
                id="maxDiscount"
                inputMode="decimal"
                value={maxDiscount}
                onChange={(e) => setMaxDiscount(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Commerce mode</Label>
            <Select value={commerceMode} onValueChange={(v) => v && setCommerceMode(v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="BOTH">Both</SelectItem>
                <SelectItem value="STANDARD">Standard only</SelectItem>
                <SelectItem value="QUICK">Quick only</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={pending}>
              {pending ? "Creating…" : "Create"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function CouponRowActions({
  id,
  code,
  isActive,
}: {
  id: string;
  code: string;
  isActive: boolean;
}) {
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex justify-end gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            await updateCoupon(id, { isActive: !isActive });
            toast.success(`${code} ${isActive ? "deactivated" : "activated"}`);
          })
        }
      >
        {isActive ? "Deactivate" : "Activate"}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            try {
              await deleteCoupon(id);
              toast.success(`${code} deleted`);
            } catch {
              toast.error("Could not delete — it may be attached to orders");
            }
          })
        }
      >
        <Trash2 className="size-4" aria-hidden />
        <span className="sr-only">Delete {code}</span>
      </Button>
    </div>
  );
}
```

- [ ] **Step 2: Write `app/(admin)/admin/coupons/page.tsx`**

The banner is not decoration. Two coupon systems coexist in this codebase, and an operator who edits the wrong one will not understand why nothing changed.

```tsx
export const dynamic = "force-dynamic";

import Link from "next/link";
import { Info } from "lucide-react";
import { getCoupons } from "@/lib/actions/coupons";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CouponDialog, CouponRowActions } from "@/components/admin/coupon-dialog";

export default async function CouponsPage() {
  const coupons = await getCoupons();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl font-semibold">Coupons</h2>
        <CouponDialog />
      </div>

      <div className="flex gap-3 rounded-lg border bg-muted/50 p-4 text-sm">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p className="text-muted-foreground">
          These are legacy coupons. Coupons built on the commerce rule engine —
          with conditions, scopes and stacking — are managed under{" "}
          <Link href="/admin/rules" className="font-medium text-foreground underline">
            Rules
          </Link>
          . A code created here will not appear there, and vice versa.
        </p>
      </div>

      <Card>
        <CardHeader />
        <CardContent>
          {coupons.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No legacy coupons
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Value</TableHead>
                  <TableHead className="text-right">Min cart</TableHead>
                  <TableHead className="text-right">Max discount</TableHead>
                  <TableHead>Mode</TableHead>
                  <TableHead className="text-right">Used</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {coupons.map((coupon) => (
                  <TableRow key={coupon.id}>
                    <TableCell className="font-mono font-medium">
                      {coupon.code}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{coupon.type}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {coupon.type === "PERCENTAGE"
                        ? `${Number(coupon.value)}%`
                        : `₹${Number(coupon.value)}`}
                    </TableCell>
                    <TableCell className="text-right">
                      {coupon.minCartValue != null
                        ? `₹${Number(coupon.minCartValue)}`
                        : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      {coupon.maxDiscount != null
                        ? `₹${Number(coupon.maxDiscount)}`
                        : "—"}
                    </TableCell>
                    <TableCell className="text-sm">
                      {coupon.commerceMode ?? "BOTH"}
                    </TableCell>
                    <TableCell className="text-right">
                      {coupon._count.orders}
                      {coupon.usageLimit != null ? ` / ${coupon.usageLimit}` : ""}
                    </TableCell>
                    <TableCell>
                      <Badge variant={coupon.isActive ? "default" : "secondary"}>
                        {coupon.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <CouponRowActions
                        id={coupon.id}
                        code={coupon.code}
                        isActive={coupon.isActive}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 3: Typecheck**

```bash
bunx tsc --noEmit
```

Expected: clean. Every column this page reads exists on the `Coupon` model at `prisma/schema.prisma:469` — `code`, `type`, `value`, `minCartValue`, `maxDiscount`, `commerceMode`, `usageLimit`, `isActive`. Do not add fields to the model for this page.

- [ ] **Step 4: Manual verification**

Visit `/admin/coupons`.

Expected: the third broken sidebar link now resolves. The legacy-vs-rules banner is visible and its link goes to `/admin/rules`. Creating `TESTCOUPON` at 10% appears in the table immediately. Deactivate flips the status badge. Delete removes it, and a coupon attached to an order fails with the toast rather than a crash.

- [ ] **Step 5: Verify all sidebar links resolve**

Click every item in the admin sidebar.

Expected: no 404s. This closes out the three missing pages named in the spec.

- [ ] **Step 6: Commit**

```bash
git add "app/(admin)/admin/coupons/page.tsx" components/admin/coupon-dialog.tsx
git commit -m "$(printf 'feat: add admin coupons page\n\nFixes the last broken sidebar link. Lists legacy coupons with usage\nagainst limit, supports create, activate/deactivate and delete. A banner\nstates plainly that rule-engine coupons live under Rules, because two\ncoupon systems coexisting is a trap for whoever operates this.\n\nCo-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>')"
```

---

## Final verification

After Task 9, run the whole slice once more:

- [ ] `bunx tsc --noEmit` — clean
- [ ] `bun run lint` — no new errors
- [ ] `bun dev`, then walk the table in Task 6 Step 8 end to end
- [ ] Every admin sidebar link resolves
- [ ] With `GOOGLE_MAPS_SERVER_API_KEY` commented out, the PDP checker still answers for `825301` via exact-pincode matching, and the ETA is labelled as an estimate

## Spec coverage

| Spec § | Covered by |
|---|---|
| §3 architecture and file list | Tasks 1–9 |
| §4 location resolution, cookie, H3 | Tasks 1, 3 |
| §5 availability, four Quick gates, engine-sourced fees | Task 4 |
| §6 ETA, Distance Matrix caching | Tasks 2, 4 |
| §7 Maps server-side, degradation, key restrictions | Task 2 |
| §8 schema changes | Task 1 |
| §9 commerce context wiring | Task 5 |
| §10 both delivery-engine bugs | Task 5 |
| §11 pincode checker, header promise, grid badges | Task 6 |
| §12 three admin pages | Tasks 7, 8, 9 |
| §13 degradation and manual verification | Every task's verification step, plus Final verification |
| §14 one dependency | Task 1 Step 1 |
