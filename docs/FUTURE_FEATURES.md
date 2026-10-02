# PEACE NURSERY — Future Features

**Last updated:** 3 October 2026

Ideas that are **not on the plan**, plus features that are **built but
deferred past first launch**. Each was considered and deliberately set
aside — none is an oversight.

`docs/REMAINING_FEATURES.md` is what we are actually doing. This file is what
we are not shipping yet (or not at all), and why. Anything here needs a fresh
decision to come back.

Each entry says what would have to change for it to be worth revisiting.
Without that, a parked-ideas file just becomes a graveyard nobody reads.

---

## Built but deferred past first launch

These exist in the codebase. UI is gated off so launch stays simple. Flip the
flag and redeploy when operations can support them.

### Peace Quick (quick commerce)

**Deferred 3 October 2026 for first launch.**

Same-day / zone-based Quick delivery, Quick ops board, product Quick toggles,
and shop `commerceMode=QUICK`.

**Flag:** `QUICK_COMMERCE_ENABLED` in `lib/constants.ts` (currently `false`).

**Why it's off for launch:** Standard delivery is enough to open. Quick needs
live zones, stock per location, and staff on the Quick ops board. Showing it
early creates expectation we cannot meet.

**Revisit when:** Hazaribagh zones are drawn, Quick assortment is stocked, and
someone owns same-day fulfilment. Then set `QUICK_COMMERCE_ENABLED = true`.

### In-app support chat

**Deferred 3 October 2026 for first launch.**

Customer floating chat widget, Postgres tickets, and `/admin/support`.

**Flag:** `SUPPORT_CHAT_ENABLED` in `lib/constants.ts` (currently `false`).

**While off:** customers use `/contact` (Resend → `support@peacenursery.in`).
Admin Support nav is hidden; `/admin/support` redirects to `/admin`.

**Why it's off for launch:** Chat needs someone monitoring tickets during
shop hours. Email-to-support is enough for early volume.

**Revisit when:** there is staff time to answer live tickets. Then set
`SUPPORT_CHAT_ENABLED = true`. Contact form can stay as a fallback.

---

## Payment-method promotions

**Dropped 5 September 2026.**

"5% off when you pay by UPI." The rule engine can express this trivially —
it's a condition on payment method and an existing discount action.

**Why it's off the plan:** the problem isn't the rule, it's the ordering.
`calculateCheckout()` computes the total before the customer reaches
Razorpay, and the payment method is only known after they get there. There
are two ways out and they are different products, neither obviously right:

1. **Ask for the method up front** in our own UI and pass it into the rule
   context. The customer sees an accurate discount before paying — but it
   changes the checkout flow, and someone can select UPI, take the discount,
   then pay by card unless we re-verify and re-price after the fact.
2. **Pay it back as Peace Points** once the method is known. No change to
   checkout and no change to `calculateCheckout()`, and the loyalty ledger
   already exists to carry it — but it's cashback, not a discount, and reads
   differently to a customer comparing prices at the moment they decide.

Rather than guess, this stays unbuilt.

**Revisit when:** payment-mix data shows a meaningful cost difference between
methods (UPI vs cards vs COD), so the discount has a number behind it — and
the owner has picked between discount-up-front and cashback-after. The second
option is cheap to build on the existing ledger if that's the choice.

---

## AI personalisation

**Dropped 5 September 2026.**

Recommendations, personalised ranking, "you might also like".

**Why it's off the plan:** there is nothing to learn from. The database has
zero orders and zero customers. A recommender trained on no behaviour returns
either the most-stocked item or noise, and both are worse than the
deterministic ordering the shop already has. It would also add a dependency
and a latency cost on the product-page path in exchange for nothing.

The catalogue is ~10 products in one city. At that size a human-curated
collection beats any model, and collections already exist.

**Revisit when:** there are enough real orders for co-purchase patterns to
mean something — realistically a few thousand — and the catalogue is large
enough that browsing it is actually hard. Neither is close.

**Cheaper things to do first:** the search analytics added on 5 September
2026 already surface zero-result queries on `/admin/analytics`. That is real
demand signal from real customers, readable by a person, needing no model.

---

## Community and user-generated content

**Dropped 5 September 2026.**

Customer posts, plant-progress feeds, a community section.

**Why it's off the plan:** a feed with no posts is an empty room, and it
signals a dead site more loudly than not having one at all. It also brings
real ongoing cost that has nothing to do with building it — moderation,
abuse handling, and a takedown path — for a business that currently has no
one to moderate it.

**Note for the frontend redesign:** `docs/Design_System_Guide.md` §11 lists
Community/UGC as possible homepage section #14. Do not build it. The guide
already says to validate its sixteen sections against real business need
rather than building all of them; this is one to skip.

**Revisit when:** there is a base of repeat customers who already talk to us
— support chat volume and review submissions are the signal — and someone is
willing to own moderation as an actual job. Reviews with photos already give
customers a way to post, and that surface is live.

---

## Services marketplace

**Dropped 5 September 2026.**

Plant care visits, installation, maintenance contracts — third parties
booking work through the platform.

**Why it's off the plan:** providers, scheduling, availability calendars,
and payouts. That is a second business with its own operations, its own
support burden and its own money movement, sharing little with a plant shop
beyond the customer list. Building it inside this codebase would tangle two
products that should be able to fail independently.

**Revisit when:** the nursery is doing enough delivery volume that
same-visit services are a natural upsell, and there are real providers ready
to be listed. Until then a phone number on the site does the same job.

---

## How to use this file

If one of these comes up again, don't quietly start it. Move it into
`docs/REMAINING_FEATURES.md` with a dated line saying what changed, so the
next person can see the decision was reversed on purpose rather than
forgotten.
