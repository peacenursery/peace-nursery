# Design

<!-- impeccable:design-schema 1 -->

## World

**Calm Canopy** — Peace Nursery as a quiet cream nursery under living greenery. Nature leads; commerce follows. Lightly Gen Z in voice and soft motion, never neon or marketplace chrome.

## Palette (locked)

| Role | Token | Hex |
|---|---|---|
| Primary | Botanical Green | `#245C45` |
| Soft botanical | Sage | `#8FAF8A` |
| Accent | Marigold | `#F2AD35` |
| Canvas | Cream / Ivory | `#F8F5ED` / `#FFFDF8` |
| Deep band | Forest Pine | `#14502D` |
| Ink | Charcoal | `#202722` |

Colour budget: ~60–70% cream/ivory, 15–25% green/pine, 5–10% sage, 3–5% marigold.

## Typography

- **Display:** Bricolage Grotesque (`--font-display`) — calm soft grotesque for brand and section titles.
- **UI / body:** Plus Jakarta Sans (`--font-sans`) — navigation, forms, prices, admin.
- Admin shell (`.pn-admin`) forces sans on headings.

## Materials & shape

- Soft canopy haze and photographic nature cutouts (`NatureAccent`).
- Arch wells (`.pn-arch`) for signature plant frames.
- Radii: control / inset / card / panel via `--pn-r-*`.
- Shadows tinted to charcoal, never pure black.

## Motion

- Hero: Motion entrance + soft leaf sway (`.pn-leaf-sway`) + light canopy parallax.
- Below fold: `Reveal` scroll fade-up.
- Controls: `active:scale-[0.98]` press.
- All collapse under `prefers-reduced-motion`.

## First viewport (home)

Peace Nursery wordmark as hero signal → one calm headline → one support line → Browse → delivery promise for the chosen pincode ("Arrives Thu 22 Oct to 825301"). Greenery canopy overhead. No card grid in the first viewport.

## Surfaces

- **Persuade:** home, our-story, marketing bands.
- **Operate:** shop, PDP, cart, checkout, account — same world, quieter chrome, task clarity first.
- **Work:** `/admin`, `/outlet`, `/rider` — staff tools. Shared shell (sidebar on desktop, bottom tabs on mobile), sans only, cream canvas, no nature accents or motion beyond state feedback. Density over decoration.

## Location and delivery promise

- "Delivering to **825301** ▾" pill in the storefront header, every page. First visit: a bottom sheet asks for the pincode; "Use my location" is a secondary button, never the only path.
- Promises are **dates**, never minutes: "Arrives Thu 22 Oct". A split cart shows "Delivery 1 of 2" groups, each with its date and fee.
- **Two kinds of product.** Platform products are Peace Nursery's: never name, badge or rate the outlet that fulfils them. Outlet products carry a quiet "Sold by Green Leaf Nursery · ★4.6" line linking to the outlet's store page — sans, Charcoal, no outlet colours or logos inside product cards. Outlet logos and banners live only on `/store/[slug]`, framed by the Peace Nursery shell.
- Not serviceable is a calm state, not an error: plain sentence + waitlist field.

## Rider app

Field register: used outdoors, one hand, on a moving phone. 56px primary actions, one primary action per screen, high-contrast ink on ivory (no sage text), large OTP and COD amount, works on a slow connection (optimistic step changes, retry on reconnect).

## Anti-references

Prior Fraunces-editorial airdrop look; Blinkit/Zepto energy; AI-purple; cream+brass generic craft (palette is ours, execution must stay canopy-led).
