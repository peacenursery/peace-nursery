# PEACE NURSERY — FRONTEND REDESIGN BRIEF

**Paste this whole file as the opening prompt for the redesign session.**

**Written:** 5 September 2026 · **Scope:** the entire customer-facing frontend
· **Not in scope:** the admin panel, the commerce engine, the data model

---

## 0. Read these before writing a single line

Do not skip this and do not skim. Every one of these documents exists because
something went wrong without it.

| Read | Why it matters to you specifically |
|---|---|
| `AGENTS.md` | This is **Next.js 16**, which differs from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before touching anything Next-specific. |
| `docs/PROJECT_CONTEXT.md` **§3** | Twelve conventions that have each already caused a real production bug. §3 is the one section you must be able to recite. |
| `docs/Design_System_Guide.md` | The approved brand system. §6 colour budget, §11 homepage, §31 hard rules, §38 the twelve-question screen test. |
| `docs/Master_Prompt_To_Generate_Assets.md` | The visual universe every image, illustration and icon must belong to. Read it even if you are not generating assets — it tells you what the brand looks like. |
| `docs/FUTURE_FEATURES.md` | Four features are **dropped, not pending**. Do not design surfaces for them. |
| `docs/REMAINING_FEATURES.md` §1 | The redesign entry, with what already exists to build on. |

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
*Sansevieria trifasciata*.

They decide in seconds, on a phone, usually in bed. They care about how a page
feels before they read a word of it. They are fluent in good design and
instantly detect a template.

### Read this next part carefully — it is the most likely way to get this wrong

`docs/Design_System_Guide.md` §37 explicitly warns against **"Gen Z + random
trendy UI."** That warning still stands, and it does not contradict this
brief.

> **Gen Z is the audience, not the aesthetic.**

Designing *for* Gen Z means: image-led, fast, opinionated, emotionally
specific, mobile-first, worth sharing.

It does **not** mean chasing whatever is currently trending. Specifically, do
not reach for:

- Neon, acid or "cyber" palettes
- Glassmorphism, brutalism, or heavy 3D
- Dark-mode-first design (this is a light brand — Guide §36)
- Meme voice, ironic copy, or excessive emoji
- Generic AI-startup gradients
- Anything that reads as a Blinkit / Zepto / Amazon / Flipkart clone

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
  for `bg-pn-marigold` only when the specific brand colour *is* the design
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
   errors / 27 warnings**. Do not regress it.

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
bun run lint               # must stay 0 errors / 27 warnings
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

- **Write no automated tests.** Standing project instruction. Verify with
  `tsc`, `lint` and `curl`.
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
