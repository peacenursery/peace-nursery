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
- Quick commerce
- Standard/multi-day delivery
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
- A quick-commerce order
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
5. Quick commerce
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

# 13. Quick commerce

Quick commerce must still look like Peace Nursery.

Do not copy Blinkit or Zepto.

The experience should communicate:

> Need something for your plants right now?

Possible visual language:

- Botanical Green
- Marigold
- Cream/Ivory
- Fast hierarchy
- Clear ETA
- Local availability

Playful copy is allowed:

> Forgot fertilizer? Relax.

But delivery information must remain factual.

Never display an unrealistic ETA.

---

# 14. Standard delivery

Standard delivery should feel:

- Calm
- Reliable
- Informative
- Trustworthy

Clearly show:

- Estimated delivery
- Delivery option
- Shipment grouping
- Availability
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

Use Tailwind spacing rather than arbitrary values.

Preferred rhythm:

- `p-2` / `gap-2` → 8px
- `p-4` / `gap-4` → 16px
- `p-6` / `gap-6` → 24px
- `p-8` / `gap-8` → 32px
- `py-12` → 48px
- `py-16` → 64px
- `py-20` → 80px
- `py-24` → 96px

Large editorial sections can use more space.

---

# 20. Border radius

Default:

- Small controls: ~8px
- Inputs: ~12px
- Cards: ~16px
- Large sections: 24px
- Hero surfaces: 24–32px
- Pills: fully rounded

Avoid making every element a pill.

The brand should feel organic, not childish.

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

Illustrations should be:

- Botanical
- Organic
- Simple
- Contemporary
- Slightly playful

Use the approved palette.

Do not introduce random colors without a reason.

---

# 24. Icons

Use one consistent icon library/style.

shadcn projects commonly use Lucide icons.

Recommended characteristics:

- Clean
- Simple
- Consistent stroke
- Easy to recognize
- Mobile-friendly

Do not mix multiple unrelated icon families.

---

# 25. Navigation

Desktop:

- Cream/Ivory base
- Charcoal text
- Botanical Green active/important states
- Clear search
- Cart/account actions
- Location/delivery information where useful

Mobile:

- Prioritize one-thumb use
- Fast search
- Cart access
- Orders/account access
- Bottom navigation if the product architecture requires it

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

The existing Peace Nursery logo is the identity anchor.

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
- Forest Pine when using the approved white logo asset

Maintain clear space.

The logo may have a more distinctive/custom serif treatment than the normal Fraunces typeface. That is acceptable.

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
- Quick-commerce
- Standard delivery
- Service
- Admin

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
