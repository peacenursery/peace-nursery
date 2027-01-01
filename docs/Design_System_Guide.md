# Peace Nursery — Next.js + shadcn/ui Design System Guide

## Status

**Design system:** Approved foundation  
**Framework target:** Next.js + shadcn/ui + Tailwind CSS v4  
**Primary mode:** Light  
**Dark mode:** Supported, but secondary  
**Display font:** Fraunces  
**UI/body font:** Plus Jakarta Sans

This document is the source of truth for AI coding agents and developers implementing Peace Nursery.

---

# 1. What Peace Nursery is

Peace Nursery is a real nursery from Hazaribagh, Jharkhand evolving into a modern plant + gardening + decor + lifestyle commerce ecosystem.

The platform will eventually combine:

- Ecommerce
- A network of partner nurseries under one brand
- Local and courier delivery
- Plants
- Pots and planters
- Gardening products
- Home/garden decor
- Plant care
- Gifting
- Services
- Content
- Community
- AI

The brand must therefore work equally well for:

- A plant product
- A ceramic planter
- A fertilizer product
- A gift box
- A plant-care service
- A landscaping service
- A locally delivered order
- A mobile app
- A delivery bag
- A physical nursery

---

# 2. Brand idea

## Core positioning

**Modern Green Lifestyle Brand**

## Visual concept

**Contemporary Botanical + Warm Editorial + Modern Commerce**

The identity should feel:

- Natural
- Modern
- Warm
- Aesthetic
- Human
- Young
- Trustworthy
- Slightly playful
- Premium but accessible

It must NOT feel like:

- An old-school nursery
- A generic eco brand
- A generic SaaS startup
- A luxury-only plant store
- Blinkit/Zepto
- Amazon/Flipkart
- A visual copy of Ugaoo/NurseryLive

---

# 3. The two-font rule

Peace Nursery has two typography jobs.

## Fraunces = personality

Use Fraunces for:

- H1
- H2
- H3
- Hero headlines
- Editorial headlines
- Campaign headlines
- Brand statements
- Marketing posters
- Emotional storytelling

Do NOT use Fraunces for:

- Body copy
- Dense product descriptions
- Navigation
- Tables
- Checkout fields
- Admin UI
- Tiny labels

## Plus Jakarta Sans = function

Use Plus Jakarta Sans for:

- Body text
- Navigation
- Buttons
- Product names
- Prices
- Search
- Filters
- Forms
- Checkout
- Order tracking
- Account pages
- Admin dashboard
- Tables
- Notifications

### Core principle

> Fraunces gives Peace Nursery personality. Plus Jakarta Sans makes Peace Nursery usable.

---

# 4. Color system

## Primary palette

| Name            | Token                  | HEX       | Role                     |
| --------------- | ---------------------- | --------- | ------------------------ |
| Botanical Green | `--pn-botanical-green` | `#245C45` | Primary brand            |
| Sage            | `--pn-sage`            | `#8FAF8A` | Soft botanical secondary |
| Marigold        | `--pn-marigold`        | `#F2AD35` | Signature warm accent    |
| Cream           | `--pn-cream`           | `#F8F5ED` | Main canvas              |
| Ivory           | `--pn-ivory`           | `#FFFDF8` | Cards/elevated surfaces  |
| Forest Pine     | `--pn-forest-pine`     | `#14502D` | Deep brand tone          |
| Charcoal        | `--pn-charcoal`        | `#202722` | Primary text             |

---

# 5. Color meaning

## Botanical Green

This is the primary Peace Nursery color.

It communicates:

- Plants
- Growth
- Trust
- Expertise
- Nature

Use it for:

- Primary CTA
- Active navigation
- Important links
- Brand badges
- Selected states
- Key actions

Tailwind/shadcn examples:

- `bg-primary`
- `text-primary`
- `border-primary`

Do not hard-code `#245C45` in components.

---

## Sage

Sage is a supporting botanical color.

Use it for:

- Soft category sections
- Plant-care cards
- Informational blocks
- Secondary surfaces
- Decorative botanical elements
- Calm supporting UI

Prefer:

`bg-pn-sage`

or semantic secondary/muted tokens where appropriate.

Do not use Sage as small body text on Cream/Ivory without checking contrast.

---

## Marigold

Marigold is the signature warm accent.

Use it sparingly.

Good use cases:

- Promotional badges
- Trending badges
- Seasonal campaigns
- Highlight markers
- Decorative sun/light elements
- Selected marketing CTAs
- Attention moments

Do NOT make every button Marigold.

Primary ecommerce actions should normally remain Botanical Green.

---

## Cream

Cream is the main brand canvas.

Use it for:

- Main page background
- Landing pages
- Editorial sections
- Marketing sections
- Large whitespace areas

This is a major part of the Peace Nursery visual identity.

The site should NOT be a wall of white.

---

## Ivory

Ivory is the elevated/light surface.

Use it for:

- Product cards
- Cards
- Modals
- Checkout sections
- Search results
- Forms
- Elevated surfaces

Cream = canvas.

Ivory = surface.

---

## Forest Pine

Forest Pine is the deepest brand color.

Use it for:

- Dark hero sections
- Footer
- Strong brand sections
- Premium moments
- Deep headings where appropriate
- Dark navigation treatments

Do not use Forest Pine for every heading.

---

## Charcoal

Charcoal is the primary text neutral.

Use it for:

- Body text
- Navigation
- Prices
- Form labels
- Icons
- Secondary headings

Avoid pure `#000000`.

---

# 6. Color hierarchy

Default consumer UI hierarchy:

**60–70%** Cream/Ivory  
**15–25%** Green/Pine  
**5–10%** Sage  
**3–5%** Marigold

This is a visual guideline, not a strict mathematical requirement.

The purpose is to prevent the site from becoming "green everywhere."

---

# 7. Shadcn semantic tokens

The project uses shadcn's semantic tokens.

Prefer these in components:

```text
bg-background
text-foreground

bg-card
text-card-foreground

bg-primary
text-primary-foreground

bg-secondary
text-secondary-foreground

bg-muted
text-muted-foreground

bg-accent
text-accent-foreground

border-border
ring-ring

bg-destructive
text-destructive-foreground
```

Do not bypass the semantic system unless there is a deliberate brand-specific reason.

---

# 8. When to use semantic vs brand-specific tokens

## Use semantic tokens for normal UI

Example:

```tsx
<Button>Buy now</Button>
```

The Button component should already use:

```text
bg-primary
text-primary-foreground
```

Do not write:

```tsx
className = "bg-[#245C45]";
```

for every button.

## Use brand-specific tokens for intentional art direction

Example:

```tsx
<div className="bg-pn-marigold">
```

is appropriate for a promotional visual block.

Use direct brand tokens when the color itself is part of the creative design.

---

# 9. Buttons

## Primary

Default:

```text
bg-primary
text-primary-foreground
```

Use for:

- Add to cart
- Buy now
- Checkout
- Confirm
- Book service
- Main CTA

## Secondary

Use:

```text
bg-secondary
text-secondary-foreground
```

for supporting actions.

## Outline

Use for:

- Learn more
- View details
- Secondary navigation
- Less important actions

## Accent

Use Marigold selectively.

Good:

- Campaign CTA
- Seasonal promotion
- Attention moment

Bad:

- Every CTA
- Every button
- Every selected state

---

# 10. Product cards

Default structure:

```text
Ivory surface
+
Product photography
+
Charcoal product name
+
Charcoal/Forest Pine price
+
Botanical Green primary action
+
Sage supporting badge
+
Marigold promotional badge when needed
```

Product imagery should dominate the card.

Do not create excessively colorful product cards.

---

# 11. Homepage

The homepage should NOT be:

```text
Banner
Categories
Products
Offers
Footer
```

It should feel like a lifestyle destination.

Possible hierarchy:

1. Location + delivery promise
2. Hero
3. Shop by vibe
4. Shop by space
5. Near you (what arrives soonest to the chosen pincode)
6. Trending plants
7. Beginner-friendly plants
8. Aesthetic collections
9. Bundles
10. Plant-care essentials
11. Decor
12. Services
13. Inspiration
14. Community/UGC
15. Trust/replacement
16. Footer

Do not implement every section automatically. Validate actual business requirements.

---

# 12. Hero sections

Use:

- Cream/Ivory background
- Large Fraunces headline
- Plus Jakarta Sans supporting text
- Botanical Green primary CTA
- Small Marigold accent
- High-quality lifestyle photography

Example:

### Fraunces

> Make your space feel alive.

### Plus Jakarta Sans

> Plants, pots and little things that make home feel more like yours.

---

# 13. Location and serviceability

Quick commerce was removed on 15 October 2026. Peace Nursery is one brand
backed by its own nursery and partner nurseries (`docs/MARKETPLACE_PLAN.md`).
Location decides what a customer sees, so it is always visible.

- **Header pill:** "Delivering to **825301** ▾" on every storefront page,
  Ivory chip, Charcoal text, a pin icon. Tapping opens the pincode sheet.
- **Pincode sheet (first visit):** bottom sheet on mobile, dialog on desktop.
  One pincode field, a "Use my location" secondary button, and saved
  addresses for signed-in customers. The address chosen at checkout always
  overrides the pill.
- **Three outcomes, three distinct messages:**
  - Served locally → normal catalogue, dates like "Arrives Thu 22 Oct".
  - Courier only → catalogue narrows to courier-safe items, with one plain line:
    "Shipping to you by courier · 4–6 days".
  - Not served → calm empty state, never an error colour: "We don't deliver
    to 825xxx yet." plus a waitlist field.
- **Who is named:** platform products never name the outlet that fulfils them. Outlet products show "Sold by <outlet> · ★rating" in sans Charcoal, linking to `/store/[slug]`; outlet branding stays on that page.

Playful copy is allowed around the sheet ("Where's your plant moving in?"),
but the outcome lines are factual. Never show a minute ETA.

---

# 14. Standard delivery

Standard delivery should feel:

- Calm
- Reliable
- Informative
- Trustworthy

Clearly show:

- Estimated delivery as a date
- Delivery grouping when a cart splits: "Delivery 1 of 2 · Arrives Thu · ₹40",
  each group its own Ivory card, with one line explaining why ("Your items come
  from two nurseries, so they arrive separately"); name the outlet only on
  groups holding its own products ("Sold by Green Leaf Nursery")
- Availability for the chosen pincode
- The size band and the natural-variation note on plants
- Replacement information

Use Green/Pine for trust.

---

# 15. Checkout

Checkout should be visually calm.

Use:

- Cream background
- Ivory cards
- Charcoal text
- Botanical Green primary action
- Minimal promotional distraction

Do not turn checkout into an advertising page.

---

# 16. Order tracking

Recommended visual sequence:

```text
Order confirmed
↓
Preparing
↓
Packed
↓
Handed to delivery partner
↓
On the way
↓
Arriving soon
↓
Delivered
```

One timeline per delivery when an order splits.

On the delivery day, show the rider's first name and a call button, and the
4-digit delivery OTP large (display size, tabular figures) with the line
"Share this only when your plant is in your hands."

Completed states can use Botanical Green.

Future states should use neutral styling.

Errors/exceptions should use functional semantic colors.

Do not use Marigold simply because it is the brand accent.

---

# 17. Functional colors

Functional colors are different from brand colors.

Use:

- Success: `#2E7D52`
- Warning: `#A96800`
- Danger: `#B6423A`
- Info: `#356B82`

Rules:

- Error = red family
- Warning = amber family
- Success = green family
- Info = blue family

Do not use Marigold for all warnings.

Do not use Botanical Green for every semantic success if clarity would suffer.

---

# 18. Typography scale

Suggested consumer hierarchy:

| Level      | Typeface |    Size |
| ---------- | -------- | ------: |
| Display    | Fraunces | 60–72px |
| H1         | Fraunces | 40–56px |
| H2         | Fraunces | 32–40px |
| H3         | Fraunces | 24–36px |
| H4         | Fraunces | 20–24px |
| Body large | Jakarta  |    18px |
| Body       | Jakarta  |    16px |
| Body small | Jakarta  |    14px |
| Caption    | Jakarta  |    12px |

Use responsive sizing.

Do not force 72px headings onto small screens.

---

# 19. Spacing

Use Tailwind spacing inside a component: `gap-2` / `p-4` / `p-6` / `p-8`.

**A section's vertical padding is not a free choice.** Write `pn-section`, or
`pn-section-tight` for a band that continues the one above it rather than
starting a new idea. Both are clamps, so they interpolate with the viewport
instead of stepping at `md`.

```
.pn-section        padding-block: clamp(3.5rem, 6.5vw, 6.5rem)
.pn-section-tight  padding-block: clamp(2.5rem, 4.5vw, 4rem)
.pn-heading-gap    margin-top: clamp(2rem, 3.5vw, 2.75rem)
```

`pn-heading-gap` is the space between a `SectionHeading` and the grid or list
it introduces.

**Why this is a rule and not a suggestion.** The first build of the customer
frontend shipped five competing section paddings — `py-16 md:py-24`,
`py-14 md:py-20`, `py-12 md:py-20`, `py-20` and `py-16` — so adjacent bands on
the homepage sat at visibly different heights and the page read as assembled
rather than composed. The tokens exist so that cannot recur.

Grid gaps between cards: `gap-4 md:gap-5`. Not `gap-3`, and not `gap-6`.

---

# 20. Border radius

Four radii. Each has a stated job. Pick by **what the thing is**, never by how
round it should look.

| Token            | Value    | Use for                                                    |
| ---------------- | -------- | ---------------------------------------------------------- |
| `rounded-lg`     | 0.75rem  | Controls: buttons, inputs, selects, chips, nav items        |
| `rounded-inset`  | 1rem     | Anything nested **inside** a card: thumbnails, steppers, mini-maps |
| `rounded-card`   | 1.25rem  | A card or tile in a grid                                    |
| `rounded-panel`  | 1.75rem  | A full-width feature block or band-level panel              |
| `rounded-full`   | —        | Pills, badges, avatars, icon chips                          |

`rounded-2xl` and `rounded-3xl` are **banned in customer code.** They say how
round a thing is, not what it is, which is why the same rank of surface ended
up drawn at 2xl in one file and 3xl in the next — 42 and 23 uses respectively,
sometimes side by side in one grid.

Do not make every element a pill. The brand should feel organic, not childish.

## The card surface

Use `.pn-card`. It carries the ground, the radius and the hairline together:

```css
.pn-card {
  background: var(--card);
  border-radius: var(--pn-r-card);
  box-shadow: inset 0 0 0 1px color-mix(in oklch, var(--foreground) 8%, transparent);
}
```

The hairline is an inset shadow, not a border, so the card costs no extra
layout box and can still be measured and gridded as if it had none.

Do not hand-write `ring-1 ring-foreground/8` or `border border-border` for a
card edge. Those were the two spellings that drifted apart (36 and 39 uses).

`.pn-card` sits in `@layer components`, so a Tailwind utility still beats it:
`pn-card bg-pn-gold-50` correctly gives the gold ground.

---

# 21. Shadows

Use restrained shadows.

Preferred:

- Subtle product card shadow
- Soft modal shadow
- Moderate dropdown shadow

Avoid:

- Heavy black shadows
- Neumorphism
- Excessive floating cards
- Every section having elevation

---

# 22. Photography

Prefer:

- Natural light
- Warm daylight
- Real homes
- Real balconies
- Real desks
- Real plants
- Real customer spaces
- Clean compositions

Avoid:

- Generic stock imagery
- Overly artificial renders
- Excessive color grading
- Fake-looking plants

---

# 23. Illustrations

All *illustration* is **code, not image files**, and lives in
`components/shared/illustrations.tsx`. Reasons: it inherits the theme, it
scales to any size without a second export, it costs no network request, and
it can be diffed in review.

The one exception is the **photographic cutout** register (see the register
table below): decorative real-plant PNGs in `public/assets/nature/`, rendered
through `nature-accent.tsx`. Those are images by nature — a photographed leaf
is not a thing you draw in SVG — and they are decoration, never illustration
doing category or emotional work.

## The four registers

The site draws in four registers. Mixing them inside one component is the
main way this system gets broken.

| Register       | Where it lives                        | How it is drawn                                                    |
| -------------- | ------------------------------------- | ------------------------------------------------------------------ |
| **Painterly**  | `illustrations.tsx`                   | Layered flat shapes, 3–5 tones, one soft shadow, no outline        |
| **Duotone**    | `icons.tsx`                           | One solid green mass + one marigold highlight                       |
| **Outline**    | `icons.tsx` (`Pot*` family)           | Single 1.5px stroke, no fill, for shape-comparison pickers          |
| **Photographic cutout** | `public/assets/nature/` via `nature-accent.tsx` | A real photographed plant, alpha-matted, decoration only |

**Painterly** carries emotional and category work: the shop-by-category rail,
empty states, the care pillars, the hero. It is what a visitor screenshots.

**Duotone** carries functional brand moments at small size: a trust row, a
delivery promise, a badge. It must read at 20px, which painterly does not.

**Outline** exists for exactly one job — a picker where the customer is
comparing *silhouettes*, like choosing a planter. Fills would make eight pots
read as eight colours instead of eight shapes.

**Photographic cutout** does one job too: decoration that keeps a section from
reading as empty. It is never content, never sits on a tap target, and never
carries meaning — every instance is `aria-hidden` with `pointer-events: none`.
It bleeds off a corner or sits on a band's bottom edge, behind the text, one
or two per viewport (`NatureAccent`, placement rules in
`public/assets/nature/README.md`). It coexists with painterly in one *section*
but never inside one *component* — a painterly disc and a photo leaf in the
same card is the register break §23 is about. No pinks or lilacs: that is
Ugaoo's palette, and this set stays greens plus white flowers. This does not
soften §22's "avoid fake-looking plants" — these are real photographs, and the
rule against renders and plastic plants stands.

## Illustration palette

Painterly work needs more tones than UI chrome does. These are
**illustration-scoped** and must never appear in interface chrome — no button,
border, background band or text takes them.

Already in the brand:

| Token           | Hex       | Role in illustration              |
| --------------- | --------- | --------------------------------- |
| `--pn-green-800`| `#14502d` | Deepest foliage, shadow side      |
| `--pn-green-600`| `#245c45` | Mid foliage                       |
| `--pn-sage-400` | `#a8c49f` | Lit foliage, highlight side       |
| `--pn-marigold` | `#f2ad35` | Sun, pollen, warm accent          |
| `--pn-cream`    | `#f8f5ed` | The disc a category icon sits on  |

New, illustration-only:

| Token                | Hex       | Role                          |
| -------------------- | --------- | ----------------------------- |
| `--pn-ill-terracotta`| `#c9784c` | Clay pots, the lit face       |
| `--pn-ill-clay`      | `#a35c37` | Clay pots, the shadow face    |
| `--pn-ill-soil`      | `#6b4a33` | Soil, cocopeat, bark, seeds   |
| `--pn-ill-blush`     | `#f0d6c6` | Warm neutral, ceramic, labels |

This does **not** contradict §3's "do not introduce a new primary colour."
None of these is a primary, none is a semantic token, none touches the UI.
They are the colours the subject matter actually is: a terracotta pot is
terracotta. The alternative — drawing soil in Botanical Green — is what makes
an illustration set look like a logo repeated nine times.

Ugaoo's own illustration set leans on pinks and lilacs. **We do not use those.**
They belong to their brand, not ours, and the earth range above is the honest
equivalent for a nursery that actually potted the plant.

## Drawing rules

- Flat layered shapes. No gradients, no strokes on painterly work, no 3D.
- Exactly **one** soft shadow per illustration, under the object, at ~8%
  Charcoal. It grounds the object; more than one makes it float.
- Build every mark on a **32×32 viewBox** so the three registers align when
  they sit in one row.
- The green mass is `currentColor` wherever an illustration must survive
  being placed on `.pn-band-pine`.
- **Verify by looking.** Rasterise the set with `sharp` and open the PNG
  before shipping. The first duotone pass had a watering can that read as a
  backpack, a van that read as a box and a house that read as an envelope —
  all of which were obvious in a render and invisible in the path data.

---

# 24. Icons

Two families, split by job. This is not "mixing unrelated icon families" — it
is one brand family and one furniture family, and the boundary is strict.

**Peace Nursery duotone set** (`components/shared/icons.tsx`) — every icon
that says something about *this business*: care pillars, delivery promises,
trust claims, empty states, category marks, product assurances.

**Lucide** — interface furniture only: arrows, chevrons, close, search, check,
plus, minus, heart, cart, star. These should look like everyone else's,
because that is how people recognise them.

The test: *would a competitor's site use this exact icon for this exact
meaning?* If yes it is furniture, use Lucide. If the icon is doing brand work,
draw it.

Never draw a brand icon that duplicates a Lucide affordance, and never use
Lucide's `Leaf`, `Sprout`, `Flower`, `TreePine`, `Droplets`, `Sun` or
`PackageCheck` — those are the six most generic marks in the library and they
are exactly where this brand should not look bought.

## Colour contract

The green mass is `currentColor`, so an icon inverts correctly inside
`.pn-band-pine` by inheriting the band's ink. The accent is
`var(--pn-icon-accent)`, defaulting to Marigold, overridable per instance for
grounds where Marigold fails.

Marigold is **1.78:1 on Cream**. It can never be the ink of a mark that
carries meaning alone — it is always a highlight on a shape that already reads
without it (§27).

---

# 25. Navigation

Desktop:

- Cream/Ivory base
- Charcoal text
- Botanical Green active/important states
- Clear search
- Cart/account actions
- Location pill ("Delivering to 825301 ▾") — always present, see §13

Mobile:

- Prioritize one-thumb use
- Fast search
- Cart access
- Orders/account access
- Bottom navigation if the product architecture requires it

Staff tools (`/admin`, `/outlet`, `/rider`):

- One shared shell: dark green sidebar on desktop, bottom tabs on mobile, ivory
  cards on cream, Fraunces for the page title only, one marigold main action
- Everything else is Sans, no nature accents, motion only for state feedback
- Outlet panel is phone-first: today's orders with an accept countdown at the top
- Rider app is a field tool: 56px primary actions, one primary action per
  screen, Charcoal on Ivory (never sage text), large OTP and COD amount

---

# 26. Mobile

Mobile is a primary experience.

Prioritize:

- 44px+ interaction targets
- Fast search
- Fast add-to-cart
- Sticky purchase actions when appropriate
- Clear delivery promise
- Simple checkout
- One-thumb navigation
- Avoid overly dense layouts

---

# 27. Accessibility

Always verify:

- Contrast
- Focus states
- Keyboard navigation
- Touch targets
- Form labels
- Screen-reader semantics
- Reduced motion

Never communicate meaning using color alone.

Example:

Bad:

> Green = delivered

Better:

> Green + check icon + "Delivered"

---

# 28. Logo usage

The dove wordmark (`public/assets/logo.png`, adopted 13 December 2026) is the identity anchor: a green dove carrying a leaf, its tail forming the stem of the "p" in "peace", over a wide-tracked "nursery". Use the full logo everywhere, icons included; the dove alone is never used in the product (owner's decision, 2 January 2027).

Files in `public/assets/`:

| File | For |
|---|---|
| `logo.png`, `logo-small.png` | Full logo, transparent. The small one is for emails and print |
| `logo-white-bg.png`, `logo-cream-bg.png` | Full logo on a background |
| `logo-reverse.png`, `logo-reverse-green-bg.png` | Ivory letters, for dark grounds |
| `logo-mono.png` | One colour, for stamps and single-colour print |
| `logo-square-white-bg.png`, `-cream-bg`, `-green-bg` | Square, whole inside a circle: WhatsApp, Instagram, Google |
| `logo-text.png`, `logo-text-white-bg.png`, `logo-text-reverse.png` | Words only |
| `logo-mark.png`, `logo-mark-white-bg.png` | Dove only, kept for outside use |
| `app-icon.png`, `/favicon.png`, `/rider-icon-*.png` | Icons, all the full logo |

Do not:

- Stretch
- Squash
- Rotate
- Add arbitrary gradients
- Add arbitrary shadows
- Change colors
- Recreate it with ordinary text
- Put it over busy images

Preferred backgrounds:

- Ivory
- Cream
- White
- Forest Pine or Green 900 with `logo-reverse.png`, or the full-colour logo on a cream plaque

Maintain clear space.

The display face, Fraunces with its SOFT axis at 100, is the closest free match to the wordmark's soft old-style serif, so headings and the logo read as one voice. The wordmark itself is artwork and still is not retyped.

The rule is:

> Logo typography can be distinctive; product/UI typography must remain systematic.

---

# 29. Marketing

Marketing can be more expressive than the transactional UI.

Use:

- Fraunces
- Cream
- Botanical Green
- Marigold
- Strong photography
- Editorial layouts

Good:

> Your empty corner is asking for a plant.

Avoid making every campaign:

> BUY NOW!!! 50% OFF!!!

Promotions can be strong, but Peace Nursery should build brand memory beyond discounts.

---

# 30. AI coding instructions

When asked to build a new component, follow this order.

## Step 1 — Identify its purpose

Is it:

- Transactional
- Discovery
- Editorial
- Promotional
- Delivery
- Service
- Admin / partner / rider

## Step 2 — Choose the visual intensity

### Transactional

Keep restrained.

### Discovery

More visual.

### Editorial

Use Fraunces strongly.

### Admin

Prioritize function.

### Marketing

Use full brand expression.

## Step 3 — Use shadcn primitives first

Prefer:

- Button
- Card
- Badge
- Input
- Dialog
- Sheet
- Tabs
- Dropdown Menu
- Select
- Tooltip
- Toast/Sonner
- Table

Do not rebuild standard primitives unnecessarily.

## Step 4 — Use semantic tokens

Prefer:

```tsx
className = "bg-primary text-primary-foreground";
```

over:

```tsx
className = "bg-[#245C45] text-white";
```

## Step 5 — Use brand-specific colors only intentionally

Example:

```tsx
className = "bg-pn-marigold";
```

for a deliberate promotional accent.

## Step 6 — Check accessibility

Before considering the component finished, verify contrast, focus and touch targets.

## Step 7 — Check brand consistency

Ask:

> Does this look like Peace Nursery?

If it could belong to any generic ecommerce website, introduce the botanical/editorial personality without damaging usability.

---

# 31. AI hard rules

### Never

- Hard-code random colors
- Introduce a new primary color
- Introduce random fonts
- Use pure black everywhere
- Make everything green
- Make everything rounded
- Make every CTA yellow
- Use Fraunces for dense UI
- Use random gradients
- Copy competitor visual identities
- Create unnecessary custom UI when shadcn already provides it

### Always

- Use the theme tokens
- Use shadcn components
- Use Tailwind utilities
- Use Fraunces for display
- Use Plus Jakarta Sans for UI/body
- Use Cream/Ivory as the visual canvas
- Use Botanical Green as the primary action
- Use Marigold intentionally
- Keep accessibility in mind
- Preserve visual hierarchy

---

# 32. File architecture recommendation

For a Next.js + shadcn project:

```text
src/
├── app/
│   ├── globals.css
│   ├── layout.tsx
│   └── ...
│
├── components/
│   ├── ui/
│   │   ├── button.tsx
│   │   ├── card.tsx
│   │   ├── badge.tsx
│   │   └── ...
│   │
│   ├── brand/
│   │   ├── logo.tsx
│   │   └── brand-mark.tsx
│   │
│   ├── commerce/
│   │   ├── product-card.tsx
│   │   ├── price.tsx
│   │   ├── cart-item.tsx
│   │   └── ...
│   │
│   └── ...
│
├── lib/
│   └── utils.ts
│
└── ...
```

The theme should live in:

```text
src/app/globals.css
```

This is intentional for shadcn/Tailwind v4.

Do not create a separate CSS file for every component.

---

# 33. Example component

Preferred:

```tsx
<Button className="rounded-lg">Add to cart</Button>
```

Let the shadcn Button own the primary color.

For a custom promotional block:

```tsx
<section className="bg-pn-marigold text-pn-charcoal">...</section>
```

For an editorial heading:

```tsx
<h2 className="font-display text-4xl font-semibold">Build your green space.</h2>
```

For normal UI:

```tsx
<p className="font-sans text-muted-foreground">Plants that fit your space, light and lifestyle.</p>
```

---

# 34. Tailwind v4 font utilities

The global theme exposes:

```text
font-display
font-sans
font-mono
```

Use:

```tsx
<h1 className="font-display">
```

for Fraunces.

Use:

```tsx
<p className="font-sans">
```

for Plus Jakarta Sans.

---

# 35. Tailwind brand colors

The global theme exposes:

```text
bg-pn-botanical-green
bg-pn-sage
bg-pn-marigold
bg-pn-cream
bg-pn-ivory
bg-pn-forest-pine
bg-pn-charcoal

text-pn-botanical-green
text-pn-sage
text-pn-marigold
text-pn-forest-pine
text-pn-charcoal
```

Use these only when the specific brand color matters.

For normal UI, prefer shadcn semantic classes.

---

# 36. Light/dark mode

Peace Nursery is fundamentally a light brand.

Light mode should be the default and primary experience.

Dark mode should:

- Remain botanical
- Use deep green rather than generic black
- Preserve warm accents
- Maintain readable contrast

Do not simply invert the entire interface.

---

# 37. Design philosophy

The design should achieve this balance:

**Nature**

- **Modern commerce**
- **Editorial design**
- **Human warmth**

Not:

**Nature**

- **Generic ecommerce**

And not:

**Gen Z**

- **Random trendy UI**

> **The visual half of this section still stands. The verbal half does not —
> see §40.** "Gen Z is the audience, not the aesthetic" governs layout,
> colour, type and motion. It no longer governs copy. The owner decided on
> 7 September 2026 that the writing should carry Hinglish and internet voice.
> A page can be visually disciplined and verbally loud at the same time; that
> combination is the point.

  ***

# 38. Final test for every screen

Before shipping a screen, ask:

1. Is it usable?
2. Is it accessible?
3. Is the hierarchy obvious?
4. Does it feel warm?
5. Does it feel modern?
6. Does it feel like Peace Nursery?
7. Is the green being overused?
8. Is Marigold being overused?
9. Is Fraunces being used only where it adds personality?
10. Is Plus Jakarta Sans handling functional UI?
11. Could this screen be mistaken for Blinkit/Zepto/Amazon/Flipkart?
12. Does the design support the long-term Peace Nursery ecosystem?

If the answer to #11 is yes, revise the visual language.

---

# 39. Final identity statement

Peace Nursery should feel like:

> **Nature, but modern.**
>
> **Commerce, but human.**
>
> **Aesthetic, but usable.**
>
> **Playful, but trustworthy.**
>
> **Local, but scalable.**

The ultimate visual goal:

> **A modern green lifestyle brand born from a real nursery.**

---

# 40. Voice and copy

**Owner decision, 7 September 2026.** This section replaces the copy half of
§37 and overrides the September 2026 redesign brief's line "do not reach for:
Meme voice, ironic copy, or excessive emoji." That brief's *visual* prohibitions —
neon, glassmorphism, brutalism, dark-mode-first, AI gradients, Blinkit/Zepto
clones — are untouched and still binding.

## The voice

Peace Nursery writes the way a friend who is good with plants texts you.
Indian, online, funny, and never selling.

Three registers, mixed deliberately:

| Register           | What it is                                | Where it belongs                                   |
| ------------------ | ----------------------------------------- | -------------------------------------------------- |
| **Hinglish**       | `Ho jayega.` `Cart khaali hai.` `Bindass.`| Confidence, reassurance, delivery promises          |
| **Internet**       | `POV:` `it's giving` `no thoughts, just leaves` | Section headings, badges, empty states        |
| **Plain English**  | Ordinary, careful sentences               | Anything load-bearing — see the hard rule below     |

## The hard rule

> **Never let a joke carry information the customer needs.**

A joke may be the *headline*. The sentence under it does the work, in plain
language, every time.

```
✅  No thoughts, just leaves
    These three survive a fortnight of neglect and a north-facing window.

❌  No thoughts, just leaves 🌿✨ (that's it, that's the plant)
```

This applies absolutely to: prices, delivery estimates, stock state, refund
and return terms, payment, address entry, error messages, and anything a
customer could act on and be wrong about. **Money, dates and availability are
never funny.** A customer who misreads "it's giving sold out" as a vibe rather
than a stock state has been failed by the copy.

Errors get the plainest voice on the site. They do not apologise, they do not
joke, and they say what happened and what to do.

## Specifics

- **Hinglish is Roman script**, not Devanagari. `Ho jayega`, not `हो जाएगा`.
  The audience reads it that way and it keeps one font doing the work.
- **Emoji: at most one**, and only where it is the whole message (a badge, a
  toast). Never inside a sentence, never in a heading, never decorative.
- **Reference, do not transcribe.** `Bindass grow karega` is a reference.
  A rage-comic panel is a transcription. The first ages; the second is a
  screenshot of 2019.
- **Retire a format when it turns.** Meme copy has a shelf life; that is the
  cost of the register and it is accepted. Anything in this file's copy tables
  is expected to be reviewed yearly. Structural copy — nav labels, button
  verbs, form labels — is never memed, so a retirement is a small edit and
  never a rebuild.
- **A button says what happens.** `Add to cart`, not `Let's gooo`. The
  vocabulary of the interface is signposting, and signposting is not a bit.
  A CTA keeps its name through the whole flow: the button that says `Publish`
  produces a toast that says `Published`.

## Accessibility of jokes

A screen reader gets the same joke, so a heading must still parse as a
sentence when read aloud with no styling. `POV: your corner is begging` reads
fine. A heading whose humour depends on a line break, a strikethrough, or an
emoji standing in for a word does not — write those out.
