---
name: Peace Nursery
description: Calm Canopy — a quiet cream nursery under living greenery; nature leads, commerce follows.
colors:
  botanical-green: "#245c45"
  sage: "#8faf8a"
  marigold: "#f2ad35"
  cream: "#f8f5ed"
  ivory: "#fffdf8"
  forest-pine: "#14502d"
  charcoal: "#202722"
  sage-50: "#f4f8f2"
  sage-100: "#eaf1e7"
  sage-200: "#d8e6d4"
  green-100: "#e2eee7"
  green-700: "#1c4b38"
  gold-100: "#fff0c9"
  neutral-200: "#eeeae0"
  neutral-300: "#ddd8cc"
  neutral-650: "#6e6a62"
  success-ink: "#276b46"
  success-tint: "#eaf2ee"
  warning-ink: "#8d5d0c"
  warning-tint: "#f6f0e6"
  danger-ink: "#b6423a"
  danger-tint: "#f8eceb"
  info-ink: "#356b82"
  info-tint: "#ebf0f3"
typography:
  display:
    fontFamily: "Fraunces, Georgia, serif"
    fontSize: "clamp(2.4rem, 5.4vw, 4.6rem)"
    fontWeight: 600
    lineHeight: 1.02
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Fraunces, Georgia, serif"
    fontSize: "clamp(1.75rem, 3.5vw, 2.5rem)"
    fontWeight: 600
    lineHeight: 1.14
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.35
  body:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.3
  work-title:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  stat-value:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1
    fontFeature: "tnum"
rounded:
  control: "0.75rem"
  inset: "1rem"
  card: "1.25rem"
  panel: "1.75rem"
  bench: "2.5rem"
  pill: "9999px"
spacing:
  section-y: "clamp(2.5rem, 5vw, 5rem)"
  section-y-tight: "clamp(1.75rem, 3.5vw, 3.5rem)"
  heading-gap: "clamp(1.75rem, 3.8vw, 3rem)"
  container: "1200px"
  container-wide: "1440px"
  work-sheet-margin: "12px"
components:
  button-primary:
    backgroundColor: "{colors.botanical-green}"
    textColor: "#ffffff"
    rounded: "{rounded.pill}"
    padding: "0 28px"
    height: "48px"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.forest-pine}"
    rounded: "{rounded.pill}"
    padding: "0 24px"
    height: "48px"
  promise-chip:
    backgroundColor: "{colors.gold-100}"
    textColor: "{colors.charcoal}"
    rounded: "{rounded.pill}"
    padding: "6px 16px 6px 6px"
  hero-bench:
    backgroundColor: "{colors.sage-100}"
    rounded: "{rounded.bench}"
  product-image-well:
    backgroundColor: "{colors.sage-50}"
    rounded: "1.35rem"
  work-nav-item:
    textColor: "{colors.charcoal}"
    rounded: "{rounded.control}"
    height: "40px"
    padding: "0 12px"
  work-nav-item-active:
    backgroundColor: "{colors.botanical-green}"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
    height: "40px"
  work-panel:
    backgroundColor: "{colors.ivory}"
    rounded: "{rounded.card}"
    padding: "20px"
  stat-tile:
    backgroundColor: "{colors.ivory}"
    rounded: "{rounded.card}"
    padding: "20px"
  stat-icon-chip:
    backgroundColor: "{colors.sage-100}"
    textColor: "{colors.green-700}"
    rounded: "{rounded.control}"
    size: "36px"
  status-pill-success:
    backgroundColor: "{colors.success-tint}"
    textColor: "{colors.success-ink}"
    rounded: "{rounded.pill}"
    padding: "4px 10px"
  page-current:
    backgroundColor: "{colors.botanical-green}"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
    size: "36px"
---

<!-- impeccable:design-schema 1 -->

# Design System: Peace Nursery

## Overview

**Creative North Star: "Calm Canopy"**

Peace Nursery as a quiet cream nursery under living greenery. Nature leads; commerce follows. Lightly Gen Z in voice and soft motion, never neon or marketplace chrome. On the storefront the world lands as **the nursery bench**: a large rounded sage panel where real potted plants (photographed cutouts with true alpha) stand at their own scale beside the facts that matter, counted from the catalogue, never typed.

Staff tools are the same world at work: **a quiet potting-shed ledger**. The menu sits directly on the cream canvas, and the work sits on one inset ivory sheet laid on top of it. Every number has an icon chip and a sentence saying what it means. Density over decoration; no nature accents in work surfaces.

Headings carry their own weight. Nothing sits above a title: no eyebrow label, no accent rule. Emphasis is one green word inside the heading, never italic, never gradient.

**Key Characteristics:**
- Cream/ivory dominant, Botanical Green for action and emphasis, Sage as ground, Marigold as a rare surface.
- Fraunces for storefront display; Plus Jakarta Sans for everything else, and for all of staff UI.
- Real plant cutouts on sage instead of photo placeholders.
- Soft charcoal-tinted shadows; hairlines (inset rings) separate work surfaces.
- One ambient moment per surface at most (seal turn, leaf sway); everything stops under reduced motion.

## Colors

Palette is **locked**: botanical greens on cream, with a sliver of marigold sun. Colour budget: ~60–70% cream/ivory, 15–25% green/pine, 5–10% sage, 3–5% marigold.

### Primary
- **Botanical Green** (#245C45): primary buttons, active nav pill, current page number, chart line and area fill, the green-weight emphasis word in headings (`text-pn-green-600`).
- **Forest Pine** (#14502D): hero display ink on the sage bench, deep bands (`.pn-band-pine`, where primary flips to Marigold for contrast), counters.

### Secondary
- **Sage** (#8FAF8A) and its tints **Sage 50 / 100 / 200**: the hero bench and plant-fallback grounds (Sage 100), image wells (Sage 50), the soft disc behind plants (Sage 200), icon chips, hover fills in staff nav and tables. Never text.

### Tertiary
- **Marigold** (#F2AD35) with **Gold 100** (#FFF0C9): the delivery-promise chip (Gold 100 ground, Marigold disc around the truck), star glyphs and rating meters, count and discount badges (nav counts, cart, chat), and the hover/current underline on text links. Always a surface, never ink on cream (1.78:1).

### Neutral
- **Cream** (#F8F5ED): page canvas, tinted table header row.
- **Ivory** (#FFFDF8): cards, panels, the staff work sheet, the seal disc.
- **Charcoal** (#202722): ink. Shadows are tinted from it, never pure black.
- **Neutral 200 / 300** (#EEEAE0 / #DDD8CC): hairlines and control borders. **Neutral 650** (#6E6A62): secondary text, the lightest text allowed.
- **Functional tones** (success / warning / danger / info, each ink on its tint): status pills, notices, deltas. Never Marigold or Botanical Green standing in for a semantic state.

### Named Rules
**The Marigold Surface Rule.** Marigold appears only as a filled surface (chip, badge, star, meter, link underline) and only where it carries meaning: delivery promise, rating, count, intent. It is never a heading decoration.

**The Real Ground Rule.** A missing photo shows a real plant cutout on Sage 100, never a "photo coming soon" box.

## Typography

**Display Font:** Fraunces (`--font-display`)
**Body / UI Font:** Plus Jakarta Sans (`--font-sans`)

**Character:** a soft old-style serif (Fraunces, SOFT 100) that matches the logo wordmark, for brand and section titles over a friendly, legible UI sans for navigation, forms, prices and all staff screens.

### Hierarchy
- **Display** (600, clamp(2.4rem, 5.4vw, 4.6rem), 1.02, -0.035em): the hero headline only, Forest Pine, max ~16ch, balanced.
- **Headline** (600, `--pn-text-h2`, 1.14): section titles via `SectionHeading`; the tag sets the size, callers do not.
- **Title** (Jakarta 600, 1rem): panel titles, card names.
- **Body / Lede** (Jakarta 400, 1.0625rem, 1.55): the standfirst under a heading (`.pn-lede`), ~42–68ch.
- **Label** (Jakarta 500, 0.8125rem): table headers, stat labels, hints. Sentence case.
- **Work title** (Jakarta 700, 1.5rem, tight): `PageHeader` h1 on every staff page.
- **Stat value** (Jakarta 700, 1.5–1.75rem, tabular): StatTile numbers. Storefront counters use Fraunces 600 at 1.75–2.25rem.

### Named Rules
**The Star Emphasis Rule.** CMS headings mark their green words with `*stars*`; `Emphasis` renders them in green weight. No italic, no gradient text. `plain()` strips stars for alt text and metadata.

**The Bare Heading Rule.** Nothing above a title: no eyebrow, no tracked-caps kicker, no marigold rule. Put the facet in the title.

**The One Serif At Work Rule.** In staff shells (`.pn-admin`) only the page title (h1) is Fraunces. Every other heading, label and number is Jakarta.

## Layout

Storefront: centred container (1200px, wide 1440px), one vertical rhythm for every band (`--pn-section-y`), one heading-to-content gap (`--pn-heading-gap`). The hero bench sits inside the container: copy left (~55%), plant cluster right (~45%) with a vertical stack of three real counters on large screens; on phones the plants lead the panel and copy and counters follow. Product rows and the photo strip swipe sideways with snap on phones and sit side by side from md up.

Staff: dark green sidebar (Green 900, no border) beside a cream page with ivory cards directly on it (24px radius, no outline). Sticky top bar: search or jump (Ctrl/Cmd+K), then the shop's name and "Taking orders" switch in the shop panel, the page customers see, and alerts. Home and Today open with what needs someone now, then today's money on a dark green card. Phones: the shop panel has bottom tabs with a raised marigold Counter button in the middle; tables drop columns before they scroll sideways.

## Elevation & Depth

Hybrid. Storefront depth is soft and charcoal-tinted; staff depth is mostly hairlines.

### Shadow Vocabulary
- **xs** (`0 1px 2px rgb(32 39 34 / 5%)`): small chips on photos, icon tiles.
- **sm** (`0 2px 8px rgb(32 39 34 / 7%)`): primary hero button, active nav pill, work sheet, linked stat tile on hover.
- **md** (`0 8px 24px rgb(32 39 34 / 9%)`): raised cards.
- **lg** (`0 16px 40px rgb(32 39 34 / 12%)`): the floating "nursery pick" card overlapping the bench.
- **card** (`.pn-card`): inset 1px hairline + 1px charcoal + 10px pine-tinted ambient.

### Named Rules
**The Hairline At Work Rule.** Staff panels and tiles are separated by a 1px ring and a 20px radius, not by shadow; shadow appears only on hover of a linked tile.

## Shapes

Generous rounding throughout. Control 12px (`rounded-xl`: nav items, inputs, pagination steps, icon chips), inset 16px, card 20px (product cards, staff panels, stat tiles, work sheet), panel 28px (review cards), bench 32–40px (hero panel, photo strip tiles). Buttons and chips are full pills. Arch wells (`.pn-arch`) frame signature plant photography. Plants sit on a soft sage disc with a blurred contact shadow so they stand rather than float.

## Components

### Buttons
- **Primary:** Botanical Green pill, white text, 48px tall on the hero, trailing arrow.
- **Secondary:** transparent pill with a 30% Forest Pine border, ivory wash on hover.
- **Press:** `active:scale-[0.98]`.

### Delivery-promise chip
Gold 100 pill with a Marigold disc holding the truck icon; "**Arrives Thu 22 Oct** to 825301", or an invitation to set the pincode. The one Marigold moment in the hero.

### Section heading
`SectionHeading`: title (with star emphasis) and an optional action link on the title's row on desktop; lede below. The `eyebrow` prop is accepted for old callers and never rendered.

### Product card
Square Sage 50 image well (1.35rem radius), slow 1.04 scale on hover, rating chip (Marigold star) on the photo, name, "Sold by" line for outlet products only, price, and a bordered green arrow tile that fills on hover. `PlantFallback` replaces missing photos.

### Reviews and photo strip
Real reviews on ivory cards (28px radius, hairline): Sage 100 quote chip, Marigold stars, verified badge, reviewer avatar initial on Green 100. Catalogue photos in 3:4 tiles (32px radius), staggered on large screens, Forest Pine gradient caption on hover/focus.

### Hero seal
A circular ivory seal with CMS words ("Grown in Hazaribagh · packed by hand ·") in tracked caps on a path around the full logo, turning once a minute. Decorative and `aria-hidden`.

### Staff navigation
Grouped `WorkNav` on Green 900: sentence-case group labels, 40px items with 18px icons, and the current page as an ivory pill with dark text. Count badges are Marigold pills. `SidebarBrand`: the reversed full logo with the panel name under it. The account card at the bottom switches panels.

### Staff panels, tiles and tables
- **Panel:** ivory, 24px radius, no outline, 20px padding, flush table bodies aligned to the title.
- **StatTile:** Sage 100 icon chip (Warning tint when it needs someone) + label, large tabular value, hint line with an optional delta (arrow + success/danger ink).
- **StatusPill:** functional tint + ink, inset 15% current-colour ring, icon always paired with the label.
- **Pagination:** Previous / numbered pages / Next; current page a filled green 36px square, count of records beside it.
- **EmptyRow:** Sage 100 inbox chip, one sentence, what to do next.
- **Chart:** `DailyArea` monotone line in Botanical Green over a 22%-to-0 area fill, dashed hairline grid, peak dot, hover tooltip, "Show as a table" fallback.

## Do's and Don'ts

### Do:
- **Do** keep Marigold to the delivery-promise chip, stars and rating meters, count/discount badges and the link intent underline.
- **Do** mark heading emphasis with `*stars*` and let `Emphasis` render it in green weight.
- **Do** use counted numbers only (products, nurseries, cities) and hide a counter that is zero.
- **Do** show a real cutout on Sage 100 when a product has no photo.
- **Do** put every staff page on `PageHeader` + `Panel` + `StatTile` + `StatusPill` + `AdminPagination`; pair every status colour with an icon.
- **Do** stop the seal, leaf sway and reveals under `prefers-reduced-motion`.

### Don't:
- **Don't** set an eyebrow, kicker or marigold rule above a heading.
- **Don't** use italic or gradient text for emphasis.
- **Don't** use Marigold as text on cream, or as a semantic status colour.
- **Don't** use display type, nature accents or ambient motion on staff surfaces.
- **Don't** use Tailwind default palette colours for status; use the functional tints.
- **Don't** invent counts, ratings, badges or stock photos.

## Motion

- Hero: staggered `pn-rise` entrance (`--pn-delay`), the seal turns (`pn-seal-turn`, 60s linear), the hanging plant sways from its hook (`pn-leaf-sway`, −2° to 2.5°, 6.5s alternate).
- Below fold: `Reveal` scroll fade-up. Images scale slowly on hover (700ms).
- Controls: `active:scale-[0.98]` press. Staff: state feedback only (colour transitions, 120ms row hover).
- Easing `--pn-ease` (0.2, 0.8, 0.2, 1); emphasis `--pn-ease-emphasis` (0.16, 1, 0.3, 1). All collapse under `prefers-reduced-motion`.

## Surfaces

- **Persuade:** home, our-story, marketing bands.
- **Operate:** shop, PDP, cart, checkout, account — same world, quieter chrome, task clarity first.
- **Work:** `/admin`, `/outlet`, `/rider` — staff tools. Shared shell (`pn-admin pn-work`): dark green sidebar on desktop, ivory cards on the cream page, Fraunces page titles only, one marigold main action per page, no nature accents or motion beyond state feedback. Density over decoration.

## Location and delivery promise

- "Delivering to **825301** ▾" pill in the storefront header, every page. First visit: a bottom sheet asks for the pincode; "Use my location" is a secondary button, never the only path.
- Promises are **dates**, never minutes: "Arrives Thu 22 Oct". A split cart shows "Delivery 1 of 2" groups, each with its date and fee.
- **Two kinds of product.** Platform products are Peace Nursery's: never name, badge or rate the outlet that fulfils them. Outlet products carry a quiet "Sold by Green Leaf Nursery · ★4.6" line linking to the outlet's store page — sans, Charcoal, no outlet colours or logos inside product cards. Outlet logos and banners live only on `/store/[slug]`, framed by the Peace Nursery shell.
- Not serviceable is a calm state, not an error: plain sentence + waitlist field.

## Rider app

Field register: used outdoors, one hand, on a moving phone. 56px primary actions, one primary action per screen, high-contrast ink on ivory (no sage text), large OTP and COD amount, works on a slow connection (optimistic step changes, retry on reconnect). Shares the work header (no sidebar) on a cream canvas.

## Anti-references

Prior Fraunces-editorial airdrop look; Blinkit/Zepto energy; AI-purple; cream+brass generic craft (palette is ours, execution must stay canopy-led); the default shadcn sidebar-plus-cards scaffold with uppercase micro-labels; photo-carousel-plus-card-grid storefronts.
