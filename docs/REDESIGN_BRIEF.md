# PEACE NURSERY — FRONTEND REDESIGN BRIEF

> **Status: delivered, 6–7 September 2026.** Both the customer frontend and
> the admin panel were rebuilt against this brief. Keep it as the standing
> reference for what the frontend is *for* and what must not break — it is no
> longer a to-do. What actually shipped, and what is still open, is in
> `docs/REMAINING_FEATURES.md` §1.
>
> Two contradictions in this file were resolved during the work, recorded here
> so the next reader is not misled. The scope line below said the admin was
> both in scope and not in scope; the owner confirmed **in scope**, and it was
> done. §5.6's lint gate has been corrected to the current baseline.

**Written:** 5 September 2026 · **Scope:** the entire customer-facing and admin frontend
· **Not in scope:** the commerce engine, the data model

---

## 0. Read these before writing a single line

Do not skip this and do not skim. Every one of these documents exists because
something went wrong without it.

| Read                                       | Why it matters to you specifically                                                                                                                                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `AGENTS.md`                                | This is **Next.js 16**, which differs from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before touching anything Next-specific.                                       |
| `docs/PROJECT_CONTEXT.md` **§3**           | Twelve conventions that have each already caused a real production bug. §3 is the one section you must be able to recite.                                                                              |
| `docs/Design_System_Guide.md`              | The approved brand system. §6 colour budget, §11 homepage, §31 hard rules, §38 the twelve-question screen test.                                                                                        |
| `docs/Master_Prompt_To_Generate_Assets.md` | The visual universe every image, illustration and icon must belong to. Read it even if you are not generating assets — it tells you what the brand looks like.                                         |
| `docs/FUTURE_FEATURES.md`                  | Four features are **dropped, not pending**. Do not design surfaces for them.                                                                                                                           |
| `docs/REMAINING_FEATURES.md` §1            | The redesign entry, with what already exists to build on.                                                                                                                                              |
| `docs/design-reference-images/`            | Twelve screenshots, **reference only — not a spec and not a target**. Read §14 before opening them: they mix a competitor with our own old sketches, and several show behaviour the product cannot do. |

When these documents and this brief disagree, **this brief wins on scope and
sequencing; the Design System Guide wins on every visual decision.**

---

## 1. The mission, in one sentence

Rebuild the customer-facing frontend from scratch so that Peace Nursery reads
as a **modern green lifestyle brand that a 22-year-old would screenshot and
send to a friend**, without breaking the commerce engine, the structured data,
or the accessibility floor underneath it.

---

## 2. Who this is for

**Primary audience: Gen Z and aesthetically-led urban Indian shoppers.**
People who buy a plant the way they buy a lamp or a poster — because of how it
will make a corner of their room feel, not because they set out to acquire a
_Sansevieria trifasciata_.

They decide in seconds, on a phone, usually in bed. They care about how a page
feels before they read a word of it. They are fluent in good design and
instantly detect a template.

### Read this next part carefully — it is the most likely way to get this wrong

`docs/Design_System_Guide.md` §37 explicitly warns against **"Gen Z + random
trendy UI."** That warning still stands, and it does not contradict this
brief.

> **Gen Z is the audience, not the aesthetic.**

Designing _for_ Gen Z means: image-led, fast, opinionated, emotionally
specific, mobile-first, worth sharing.

It does **not** mean chasing whatever is currently trending. Specifically, do
not reach for:

- Neon, acid or "cyber" palettes
- Glassmorphism, brutalism, or heavy 3D
- Dark-mode-first design (this is a light brand — Guide §36)
- ~~Meme voice, ironic copy, or excessive emoji~~ — **superseded, see below**
- Generic AI-startup gradients
- Anything that reads as a Blinkit / Zepto / Amazon / Flipkart clone

> **Superseded on 7 September 2026 — copy only.** The owner decided the
> writing should carry Hinglish and internet voice, and
> `docs/Design_System_Guide.md` **§40** is now the standing rule for it. Every
> other line in the list above is untouched and still binding: this was a
> decision about *words*, not about neon, glass, gradients or dark mode.
>
> §40 carries the constraint that makes it safe: **a joke may be the headline,
> but the sentence under it does the work in plain language.** Prices,
> delivery estimates, stock state, refunds, payment and errors are never
> funny. Read §40 before writing a single string.

The brand already has a distinctive aesthetic. Your job is to **execute it
properly for the first time**, not to replace it with a trend that will look
dated in eight months.

---

## 3. What you inherit and may not change

The brand identity is **already approved and is not being redesigned**. If you
believe it should be, stop and raise it with the owner rather than acting.

**Fixed:**

- **Palette.** Botanical Green `#245C45`, Sage `#8FAF8A`, Marigold `#F2AD35`,
  Cream `#F8F5ED`, Ivory `#FFFDF8`, Forest Pine `#14502D`, Charcoal `#202722`.
  Do not introduce a new primary colour. Full 50–900 ramps for green, sage,
  gold and neutral **already exist** in `app/globals.css` (457 lines) — use
  them; do not invent new hex values.
- **Type.** Fraunces for display, Plus Jakarta Sans for everything functional.
  Both are already wired in `app/layout.tsx` as `--font-display` and
  `--font-sans`. Fraunces never touches body copy, forms, tables, navigation
  or admin (Guide §3).
- **Logo.** Do not recreate, recolour, or substitute it (Guide §28).
- **Colour budget.** 60–70% cream/ivory · 15–25% green/pine · 5–10% sage ·
  3–5% marigold (Guide §6). The current build is nowhere near this — it is
  mostly white. Fixing that is one of your main jobs.
- **Semantic tokens.** Use `bg-primary` / `text-muted-foreground` etc. Reach
  for `bg-pn-marigold` only when the specific brand colour _is_ the design
  decision (Guide §8).

**You may freely change:** layout, composition, section order, spacing rhythm,
component structure, motion, imagery treatment, copy, and the entire homepage.

---

## 4. Hard technical constraints

These are not style preferences. Breaking any of them breaks the build or the
site, and several have done so before.

- **`Button` uses a custom `asChild` prop** (`lib/slot.tsx`). **Dialog,
  DropdownMenu, Sidebar, Select and Popover use base-ui's `render` prop.**
  Mixing the two is the single most common build break in this codebase.
- **`Select`'s `onValueChange` returns `string | null`** — always guard.
- **`export const dynamic = "force-dynamic"`** must be the first line of any
  server page that touches the database.
- **`params` and `searchParams` are Promises** — always `await` them.
- **A `"use server"` file may only export async functions.** Exporting a
  constant from one 500s every page that imports it. Constants go in
  `lib/constants.ts`.
- **Never import a Prisma-touching module into a client component.**
  `lib/location.ts`, `lib/delivery-availability.ts`, `lib/loyalty.ts`,
  `lib/gift-cards.ts`, `lib/bundles.ts` and everything in `lib/actions/` are
  server-only. Shared pure helpers belong in `lib/constants.ts`.
- **`setState` in an effect body** trips the React Compiler lint. Use
  `useSyncExternalStore` for capability checks, or move it into an event
  handler.
- **Money:** paise (integer) in the engine, `Decimal` in the DB, rupees at UI
  boundaries — exactly one conversion per crossing. **Never compute a total in
  a component.** `calculateCheckout()` is the only place totals are computed.
- **Never convey state by colour alone.** Always pair with an icon and text.
- Prisma client is `@/generated/prisma/client`, never `@prisma/client`.

---

## 5. What must still work when you are finished

Treat these as regression tests you run by hand.

1. **Product JSON-LD on the PDP.** `app/(customer)/shop/[slug]/page.tsx`
   renders `application/ld+json` with `offers.priceCurrency: "INR"` and
   `aggregateRating`. **The structured-data price must keep matching the
   rendered price exactly.** If you restyle `PriceDisplay`, verify both still
   agree.
2. **Open Graph tags** in the same file's `generateMetadata`.
3. **`app/sitemap.ts` and `app/robots.ts`** keep resolving.
4. **The delivery-availability gates.** Four distinct customer-facing reasons a
   product may be unavailable for Quick (not enabled, zone not live, not
   stocked in that zone, out of stock nearby, outside hours). Each has its own
   wording for a reason. Do not collapse them into "Unavailable."
5. **Accessibility floor:** 44px+ touch targets, visible focus states,
   keyboard navigation, form labels, `prefers-reduced-motion` respected, and
   contrast verified on cream and ivory (Sage on Cream is the one that
   usually fails — Guide §5).
6. **Baseline health:** `bunx tsc --noEmit` clean, `bun run lint` at **0
   errors / 10 warnings** (was 27 before the redesign; the drop is unused
   variables that became used and imports removed with their components —
   nothing was suppressed). Do not regress it.

---

## 6. Where the frontend is today

**15 customer routes**, all functional and all visually generic:

```
/                          /shop              /shop/[slug]
/search                    /cart              /checkout
/order-confirmation/[id]   /auth/login        /account
/account/orders            /account/orders/[id]
/account/orders/[id]/return
/account/wishlist          /account/plants    /account/points
```

**34 customer components** and **25 shadcn primitives** already exist. Reuse
them. `ProductCard`, `PriceDisplay`, `DeliveryPromise`, `LocationPicker`,
`StarRating`, `SearchCommand`, `PrivateImageGallery` are all sound and should
be restyled rather than rebuilt.

**The homepage is the worst offender.** It is currently three stacked
sections — `hero → category grid → product grid` — which is the exact
structure `Design_System_Guide.md` §11 rules out. It fails the Guide's own
final test (§38 #11: "could this be mistaken for Blinkit/Zepto/Amazon?").

**Known cruft:** `app/globals.css.bak` is a stray backup file. Delete it.

---

## 7. The homepage brief specifically

§11 of the Guide lists sixteen possible sections and explicitly says **do not
build all of them** — validate against real business need.

This business is: **one nursery, one city (Hazaribagh), ~10 products, zero
customers so far, two delivery modes.** Design for that, not for a catalogue
of 10,000 SKUs.

**Build these:**

1. **Location + delivery promise** — the single most differentiating thing
   here. A returning visitor should see "Quick delivery in 45 minutes to
   825301" before anything else. `LocationPicker` and `DeliveryPromise` exist.
2. **Hero** — Fraunces at real display scale, cream/ivory ground, one
   Botanical Green CTA, one small Marigold accent, lifestyle photography.
   Editorial, not a banner carousel.
3. **Shop by vibe / by space** — this is how the audience actually thinks
   ("something for my desk", "low effort", "my balcony gets no sun"). Far
   better than a category tree for a ten-product catalogue.
4. **Quick commerce** — energetic but unmistakably Peace Nursery. Speed comes
   from composition and copy, never from copying Blinkit's colours. ETAs must
   stay factual; never display an unrealistic one (Guide §13).
5. **Beginner-friendly / trending** — real reassurance for a first-time buyer.
6. **Bundles** — these now exist as real products with real component-derived
   stock. Show them properly.
7. **Trust / replacement** — plants die in transit; saying what happens then
   converts better than pretending otherwise.
8. **Footer** — Forest Pine is the right home for it.

**Do not build:** Community/UGC (dropped — see `docs/FUTURE_FEATURES.md`),
Services (dropped), Inspiration/editorial content (no content exists yet —
an empty content hub is worse than none).

---

## 8. Suggested sequence

Do not attempt the whole frontend in one pass. Work in slices, verify each,
and commit each separately.

1. **Foundation.** Audit `app/globals.css` against the Guide, fix the colour
   budget at the token level, set the type scale (Guide §18) with responsive
   sizing, settle radius (§20) and shadow (§21) conventions. Delete
   `globals.css.bak`. Nothing visual ships yet — this makes everything after
   it cheap.
2. **Shell.** Header, navigation, footer, mobile one-thumb navigation. Every
   page inherits this, so it pays back immediately.
3. **Homepage.** The single biggest perception change.
4. **Shop + PDP.** Highest commercial value. **Guard the JSON-LD.**
5. **Cart + checkout.** Guide §15: calm, minimal promotional distraction. Do
   not turn checkout into an advertising page.
6. **Account, orders, plants, points.** Order tracking has a real visual
   sequence to honour (Guide §16).
7. **Empty, error and loading states.** Guide §21–23 of the asset prompt.
   These are where a brand usually gives itself away as unfinished.

---

## 9. Definition of done, per screen

Before you consider any screen finished, answer all twelve questions in
`Design_System_Guide.md` §38 — particularly:

- Is the green being overused?
- Is Marigold being overused?
- Is Fraunces used **only** where it adds personality?
- **Could this be mistaken for Blinkit / Zepto / Amazon / Flipkart?**

If the last one is a yes, revise before moving on.

Then verify, and report what you actually observed rather than what you
assume:

```bash
bunx tsc --noEmit          # must exit 0
bun run lint               # must stay 0 errors / 10 warnings
curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/<route>
```

A dev server may already be running on :3000. **Next 16 refuses a second one
for the same directory — use the existing one, do not kill it.**

---

## 10. Decide these yourself

Do not stop to ask. Make the call, state it, move on.

- Section order and composition within the constraints above
- Spacing rhythm, radius and shadow specifics
- Motion and transitions (subtle, and always honour `prefers-reduced-motion`)
- Copy voice within the brand's register — warm, human, lightly playful,
  never shouty (Guide §29)
- Which existing components to restyle versus replace

## 11. Stop and ask about these

- Anything that would change the **brand identity itself** — palette, fonts,
  logo. Three approved documents depend on it; changing it is a different job
  from this one.
- Anything requiring **photography or illustration that does not exist**. The
  design depends on real imagery (Guide §22, asset prompt §11–13). If a
  section needs assets nobody has, say so rather than filling it with stock
  or leaving grey boxes. `docs/Master_Prompt_To_Generate_Assets.md` is the
  system for commissioning them.
- Anything that would change **what a customer is charged**, or touch
  `lib/commerce/`.

---

## 12. Working agreement

- **Run the smoke suite.** `bun test scripts/smoke`, alongside `tsc` and `lint`.
  The "write no automated tests" instruction that stood here was lifted on
  12 Sep 2026; see `docs/PROJECT_CONTEXT.md` and `scripts/harness/README.md`.
- Work on a branch, verify the merged result, merge to `main` locally.
  **Do not push** — that is the owner's call.
- Commit trailer: `Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>`
- **Report what you actually observed, never what you assume.** Two
  implementers on this project reported numbers that did not match reality,
  and each cost a full review cycle.
- If you find something broken that is not in this brief, say so plainly and
  fix it if it is in the path of what you are doing. Most of the value
  delivered on this project came from things nobody had written down.

---

## 13. The bar

> **Nature, but modern. Commerce, but human. Aesthetic, but usable.
> Playful, but trustworthy. Local, but scalable.**

A visitor should be able to tell it is Peace Nursery **with the logo removed**.

If the finished homepage could carry any other plant shop's name without
anyone noticing, it is not done.

---

## 14. Reference images — `docs/design-reference-images/`

Twelve screenshots.

> **These are reference only.** Loose inspiration — not a specification, not
> a target, not a checklist. Nothing in this folder is a requirement, and
> nothing in it has been approved. No screen here has to be reproduced, and
> matching one is never a reason to do anything.
>
> Where a reference and `docs/Design_System_Guide.md` disagree, **the Guide
> wins, every time.** Where a reference and this brief disagree, the brief
> wins. A reference image is the weakest input in the room.

Use them the way you would use a mood board: to see what has already been
tried, borrow a composition idea, and move on. Then design the thing properly.

### 14.1 They are not all competitors

Worth knowing before you look, because the folder was handed over as
"competitor sites" and half of it isn't. Six of the twelve carry the Peace
Nursery wordmark and the footer line _"Cultivating tranquility in every
home"_ — they are our own earlier sketches. The other six are a competitor,
**GreenHaus**.

| File (by time) | Brand             | Screen                                     |
| -------------- | ----------------- | ------------------------------------------ |
| `203658`       | GreenHaus         | Product detail — Peace Lily                |
| `203713`       | GreenHaus         | Seeds collection, filter rail              |
| `203728`       | GreenHaus         | Landing / hero + curated collections       |
| `203742`       | GreenHaus         | "Most Loved" row, brand-story band, footer |
| `203813`       | GreenHaus         | Shop by Material, size guide               |
| `203836`       | _(unbranded)_     | "Buy Any 4 @ ₹999" bundle promo banner     |
| `203859`       | **Peace Nursery** | Cart — "Your Green Sanctuary"              |
| `203906`       | **Peace Nursery** | Checkout — "Secure Checkout"               |
| `203915`       | **Peace Nursery** | Order tracking — "Track Your Order"        |
| `203924`       | **Peace Nursery** | Account — "My Living Sanctuary"            |
| `203938`       | **Peace Nursery** | Service — "Dr. Green Diagnosis"            |
| `204003`       | **Peace Nursery** | Product detail — Peace Lily                |

Neither set carries authority.

- **The GreenHaus six** show what a competitor chose to do. Useful for
  spotting a good composition and for knowing what to avoid looking like.
  `Design_System_Guide.md` §31 forbids copying a competitor's visual identity;
  that rule stands regardless of how good a screen looks.
- **The Peace Nursery six** are earlier internal sketches, not an approved
  design. They were not built against the current system and several show
  behaviour the product does not have (§14.4). Being "ours" does not make them
  right — treat them as one more opinion.

### 14.2 Ideas worth a look — composition only

None of these is a requirement. They are simply the compositions in the folder
that survive contact with the brand system, listed so you don't have to hunt
for them. Take one, adapt it, or ignore all of them and do better.

- **PDP care-attribute chips** (`203658`, `204003`). A row of small chips —
  Light · Water · Soil · Pet-safe — sitting above the buy button. This is the
  single best idea in the set: it answers a beginner's real question before
  they scroll, and it is unmistakably a plant shop rather than a generic
  store. `Product.careGuide` already holds this information as prose; see
  §14.4 for what turning it into chips actually costs.
- **Trust row under the CTA** (`203658`): Arrives Healthy · Free Replacement
  · Free Care Support. This is Guide §11's "trust/replacement" section
  earning its place at the point of decision rather than in the footer.
- **Bento collection grid** (`203813`, `203728`) — one large tile plus
  smaller ones, image-led with the label over the image. Good answer to
  "shop by space / by vibe" for a small catalogue: it looks abundant without
  needing many products.
- **Delivery-grouped cart** (`203859`) — line items grouped under Quick
  Delivery (1–2 days) and Standard Delivery (3–5 days). Read §14.4 before
  building this; it is the most architecturally expensive idea in the folder.
- **Free-delivery progress bar** in the cart summary (`203859`). Build this —
  `CheckoutResult` already returns `amountToFreeDelivery` and
  `freeDeliveryThreshold`. It is a wire-up, not a feature.
- **Order-tracking timeline** (`203915`) — vertical, completed states filled
  green with a check, current state ringed, future states neutral grey. This
  matches `ORDER_PROGRESS_ORDER` almost exactly and matches Guide §16.
  `components/customer/order-status-timeline.tsx` already renders this shape;
  it needs styling, not rebuilding.
- **"Upcoming Care" strip** on the account page (`203924`) — Monstera: water
  in 2 days · Fiddle Leaf: rotate today. Build this. `UserPlant.nextWaterAt`
  is already computed and indexed for exactly this query.
- **Dark editorial band** (`203742`) — a full-bleed deep-green section
  breaking up light sections for the brand story. Correct use of Forest Pine
  per Guide §5. Take the structural idea, not their lime-on-green colouring.
- **Empty-state card with a dashed border** for "Add a Plant" (`203924`) —
  quiet, inviting, not sad. Matches the asset prompt §21.

### 14.3 Reject outright

These appear in the images and violate the approved system. Do not carry them
across, and do not let "but the reference does it" override §3 of this brief.

- **Acid/lime yellow** — GreenHaus's accent (`203728`, `203742`). It is not
  Marigold and it is not in our palette. Marigold `#F2AD35` is a warm ochre;
  their lime is a cold neon. Using it would break the palette rule outright.
- **Coral / salmon "Buy Now" button** (`203658`). Not in the palette. Primary
  actions are Botanical Green (Guide §9).
- **Mixed currency.** The mocks show `$` and `₹` interchangeably, sometimes on
  the same screen (`203906`, `204003`). This product is **INR only**. Every
  price renders through `PriceDisplay`.
- **Lowercase trend navigation** — shop / drops / care / vibe (`203728`).
  This is precisely the "random trendy UI" Guide §37 warns against, and it
  will read as dated quickly.
- **Competitor wordmark treatment.** The oversized lime GreenHaus footer
  logotype (`203742`) is their identity. Ours is fixed (Guide §28).

### 14.4 Things in the images the product cannot actually do

This is the reason to read §14 before the folder. These screens show
behaviour that does not exist, and a reference image is never a reason to
build one — **the risk is producing a screen that looks finished and lies to
the customer.**

If you want any of these for real, it is a conversation with the owner and a
separate piece of work. Do not fake it to match a picture.

1. **"Dr. Green Diagnosis" service (`203938`) — do not build.** Services are
   **dropped**, see `docs/FUTURE_FEATURES.md`. There is no provider model, no
   scheduling and no diagnosis backend. A beautiful form that submits into
   nothing is worse than no page.
2. **Split-mode cart (`203859`).** The mock groups one cart into Quick and
   Standard sections. The real architecture is **one cart with a single
   `cart.commerceMode`** — mode is a property of the cart, not of a line. A
   genuinely mixed-mode cart would mean per-line fulfilment, two delivery fees
   and two promises in one order, and would change `calculateCheckout()`,
   order creation and the reservation path. **Do not implement it as a visual
   grouping over a single-mode cart** — that lies to the customer about how
   their order will arrive. Either raise it with the owner as a real feature,
   or design a cart honest about being one mode at a time.
3. **Delivery-method picker at checkout (`203906`)** — Standard free /
   Expedited Plant Care $5.00. There is no shipping-method selector. The
   delivery fee comes from the rule engine and the resolved service zone. A
   picker would need `DELIVERY_RULE` work and a schema change. Not a styling
   task.
4. **"Estimated Tax" line (`203859`, `203906`).** `tax` is currently a
   hard-coded `0` placeholder in `calculateCheckout()`. Do not render a tax
   row that always says zero — either omit it or get the owner to decide GST
   treatment first.
5. **Structured care attributes as chips (`203658`, `204003`).** We store
   `Product.careGuide` as free prose plus `wateringIntervalDays` as an
   integer. Rendering reliable Light / Water / Soil / Pet-safe chips needs
   real columns. **Flag this to the owner as a small schema addition** — it is
   worth doing, it is additive, and the PDP is much weaker without it. Do not
   parse the prose with a regex.
6. **Difficulty and Environment filters (`203713`)** — Beginner Friendly /
   Intermediate / Expert, Full Sun / Partial Shade / Indoor. Same problem:
   no such attributes exist. Same recommendation: propose the columns rather
   than fake the filter.
7. **"Best Seller" badges (`203713`).** Requires order history. The database
   has **zero orders**. A hard-coded best-seller badge is a lie on day one.
   "Low Stock" is fine — that one is derivable from `Inventory.available`.
8. **Inline content cards** — "Seed Starting Guide", "Care Guide →" links
   (`203713`, `203924`). No content hub exists. Do not scatter links to pages
   that will 404.
9. **"Shipped" as a distinct step (`203915`).** Our vocabulary has
   `OUT_FOR_DELIVERY` but no separate `SHIPPED`. Use `ORDER_PROGRESS_ORDER` —
   do not add a status to match a picture.
10. **Seeds as a category (`203713`).** Not in the catalogue. Ten products,
    none of them seeds.

### 14.5 How to use them, in one line

> Glance at them, take a composition idea if one is genuinely better than
> yours, take **colour and type from neither**, build nothing from §14.4, and
> do not let a screenshot outrank the Design System Guide or your own
> judgement.

If you finish the redesign without having opened this folder again after the
first pass, that is a perfectly good outcome.
