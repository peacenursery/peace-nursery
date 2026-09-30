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

Peace Nursery wordmark as hero signal → one calm headline → one support line → Browse (+ Quick if ETA real) → delivery promise. Greenery canopy overhead. No card grid in the first viewport.

## Surfaces

- **Persuade:** home, our-story, marketing bands.
- **Operate:** shop, PDP, cart, checkout, account — same world, quieter chrome, task clarity first.

## Anti-references

Prior Fraunces-editorial airdrop look; Blinkit/Zepto energy; AI-purple; cream+brass generic craft (palette is ours, execution must stay canopy-led).
