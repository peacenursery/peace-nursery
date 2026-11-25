# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: Gen Z and aesthetically-led urban Indian shoppers buying plants the way they buy a lamp or poster — for how a corner of a room will feel. They decide in seconds, usually on a phone.

Secondary (staff tools):
- Peace Nursery admin staff running catalogue, prices per market, outlets, routing overrides, finance and support in `/admin`.
- Outlet owners and staff managing their own products and prices, platform listings, stock, capacity and assigned orders in `/outlet` — often on a phone, often not tech-first.
- Riders (each belongs to an outlet) completing deliveries, OTP and COD in `/rider`.

## Product Purpose

Peace Nursery is a plant storefront over a network of outlets: platform-owned outlets and verified partner nurseries. Two kinds of product: **platform products** (owner's catalogue and per-city price, sold by Peace Nursery, fulfilled by whichever outlet the router picks; nationwide courier only from platform-owned outlets with courier on) and **outlet products** (created, categorised and priced by one outlet, sold by it under a visible "Sold by" line, local delivery only). Requirements: `docs/PRD.md`; architecture and decisions: `docs/MARKETPLACE_PLAN.md`. Quick commerce was deleted on 15 October 2026.

Success: a first-time visitor can tell it is Peace Nursery with the logo removed, find something for their space, trust delivery and replacement, and complete checkout without confusion.

## Positioning

A working nursery selling a modern green lifestyle, not a generic plant marketplace and not a Blinkit/Zepto clone. Locality is a real operational promise — a nearby nursery and a delivery date that holds — not marketing theatre. No minute ETAs.

## Operating Context

Customer journey: pincode → discover (home / shop / search, only what reaches that pincode) → product → cart (split into deliveries only when one nursery can't fill it) → checkout (Razorpay; COD per market) → per-delivery tracking with OTP → account (orders, wishlist, My Plants watering reminders, points).

Admin: outlets, catalogue and size standards, price book per market, offers review, stock, orders and routing, finance and settlements, support, CMS. Outlet panel: own products and categories, platform listings, stock, coupons, orders, service area and fees, earnings. Rider PWA: deliveries, OTP, COD. Leaflet + OSM for service-area maps.

## Capabilities and Constraints

- Platform products: one price per market, fulfilling outlet never shown. Outlet products: outlet's price, seller always shown (E-Commerce Rules seller disclosure).
- Money: paise in the engine, Decimal in DB, rupees at UI; `calculateCheckout()` is the only place totals are computed.
- Unavailability has distinct reasons (not delivered to this pincode, out of stock here, not in this size here); do not collapse copy.
- Product JSON-LD and OG tags on PDP must stay accurate; structured-data price must match rendered price.
- Next.js 16 App Router, React 19, shadcn/ui + Tailwind v4, Prisma 7, self-hosted Postgres (own auth and realtime), Cloudflare R2 for files, Razorpay, WhatsApp, Web Push.
- Button uses custom `asChild`; Dialog/Dropdown/Select/Popover use base-ui `render`. Do not mix.
- Never import Prisma-touching modules into client components.
- Dropped (do not design for): Community/UGC, Services as a product line beyond existing diagnosis surfaces already in code, Inspiration/editorial hub with no content.

## Brand Commitments

- **Name:** Peace Nursery. Logo must not be recreated, recoloured, or substituted.
- **Palette (locked for this redesign):** Botanical Green `#245C45`, Sage `#8FAF8A`, Marigold `#F2AD35`, Cream `#F8F5ED`, Ivory `#FFFDF8`, Forest Pine `#14502D`, Charcoal `#202722`, plus existing ramps/semantic tokens in `app/globals.css`. Do not introduce a new primary colour. Colour budget remains roughly 60–70% cream/ivory, 15–25% green/pine, 5–10% sage, 3–5% marigold.
- **Light-first brand.** Dark mode may exist as secondary; do not flip to dark-mode-first.
- **Voice:** warm, human, lightly playful; Hinglish/internet voice allowed in marketing headlines with plain-language support sentences. Prices, delivery, stock, refunds, payment, and errors are never jokes.
- **2026-10 redesign decision:** keep the colour theme; redesign typography, layout, composition, motion, shell, and customer surfaces. Treat the prior look as anti-reference for everything except colour.
- **2026-10 direction steer (user):** nature and greenery first; calmer overall energy; lightly Gen Z (voice + soft interaction, not neon/trend costume); purposeful animation or light 3D only when it strengthens the plant presence; honour `prefers-reduced-motion`.

## Evidence on Hand

- Design system and context: `docs/Design_System_Guide.md`, `docs/PROJECT_CONTEXT.md`, `DESIGN.md`.
- Nature accent assets and shared icons under `components/shared/` and public nature imagery as documented in-repo.
- Catalogue scale today: roughly ten products, one city (Hazaribagh), zero partner outlets, zero historical orders — do not invent bestseller badges, ratings volume, or order counts.
- No commissioned lifestyle photography set yet; do not fake product UI screenshots or claim photos that do not exist. Prefer real catalogue images and nature accents; flag missing photo needs rather than filling with stock theatre.

## Product Principles

1. Local nursery truth over marketplace theatre.
2. Delivery promises stay factual and reason-specific.
3. Aesthetic enough to share, usable enough to buy on a phone in bed.
4. Colour carries brand recognition; craft carries the redesign.
5. Never look like Blinkit, Zepto, Amazon, or Flipkart.
6. Peace Nursery's shell and standards around every product; outlets are named only where they are the seller.

## Accessibility & Inclusion

WCAG AA contrast on cream/ivory (Sage on Cream is the known failure mode). 44px+ touch targets, visible focus, keyboard navigation, `prefers-reduced-motion` respected. Never convey state by colour alone.
