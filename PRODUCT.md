# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: Gen Z and aesthetically-led urban Indian shoppers buying plants the way they buy a lamp or poster — for how a corner of a room will feel. They decide in seconds, usually on a phone.

Secondary: Nursery operators and staff in Hazaribagh running catalogue, zones, orders, and fulfilment through the admin panel.

## Product Purpose

Peace Nursery is a dual-mode plant commerce platform from a real nursery in Hazaribagh, Jharkhand: Standard multi-day delivery nationwide, and Quick local fast delivery with per-zone assortment and promise. One account, one cart architecture, one commerce engine; two fulfilment experiences.

Success: a first-time visitor can tell it is Peace Nursery with the logo removed, find something for their space, trust delivery and replacement, and complete checkout without confusion.

## Positioning

A working nursery selling a modern green lifestyle, not a generic plant marketplace and not a Blinkit/Zepto clone. Speed and locality are real operational promises (zone-backed Quick ETA), not marketing theatre.

## Operating Context

Customer journey: discover (home / shop / search) → product → cart (one commerce mode at a time) → checkout (Razorpay) → order tracking → account (orders, wishlist, My Plants watering reminders, points).

Admin: catalogue, collections, zones, inventory, orders, support, CMS blocks. Leaflet + OSM for zone maps.

## Capabilities and Constraints

- Dual commerce modes: Standard and Quick; cart has a single `commerceMode` (no mixed-mode cart UI).
- Money: paise in the engine, Decimal in DB, rupees at UI; `calculateCheckout()` is the only place totals are computed.
- Delivery availability has four distinct Quick failure reasons; do not collapse copy.
- Product JSON-LD and OG tags on PDP must stay accurate; structured-data price must match rendered price.
- Next.js 16 App Router, React 19, shadcn/ui + Tailwind v4, Prisma 7, NextAuth (Google), Razorpay, Cloudflare R2.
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

- Design system and redesign brief: `docs/Design_System_Guide.md`, `docs/REDESIGN_BRIEF.md`, `docs/PROJECT_CONTEXT.md`.
- Nature accent assets and shared icons under `components/shared/` and public nature imagery as documented in-repo.
- Catalogue scale today: roughly ten products, one city for Quick, zero historical orders — do not invent bestseller badges, ratings volume, or order counts.
- No commissioned lifestyle photography set yet; do not fake product UI screenshots or claim photos that do not exist. Prefer real catalogue images and nature accents; flag missing photo needs rather than filling with stock theatre.

## Product Principles

1. Local nursery truth over marketplace theatre.
2. Delivery promises stay factual and reason-specific.
3. Aesthetic enough to share, usable enough to buy on a phone in bed.
4. Colour carries brand recognition; craft carries the redesign.
5. Never look like Blinkit, Zepto, Amazon, or Flipkart.

## Accessibility & Inclusion

WCAG AA contrast on cream/ivory (Sage on Cream is the known failure mode). 44px+ touch targets, visible focus, keyboard navigation, `prefers-reduced-motion` respected. Never convey state by colour alone.
