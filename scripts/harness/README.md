# Harness API

Test files live in `scripts/smoke/`, run in lexicographic order by `bun test`
(files are sequential by default in bun 1.3.13 — `--parallel` is opt-in).

```bash
bun test scripts/smoke              # everything
bun test scripts/smoke/40-admin     # one tier (substring match on path)
bun test scripts/smoke --bail=5     # stop early while triaging
```

Import the app through the `@/` alias (`@/lib/prisma`), and the harness by
relative path (`../harness/session`).

## env.ts

```ts
BASE                  // "http://localhost:3000"
NS                    // "pntest_" — prefix on everything we create
RUN_ID                // distinguishes concurrent runs
assertSafeTarget()    // throws unless localhost + non-prod DB. Preflight calls it.
testId(label)         // "pntest_<label>_<run>_<rand>"
testEmail(label)      // same, @pntest.invalid (RFC 2606 — cannot resolve or collide)
```

## net.ts

```ts
fileIp(import.meta.url, suffix?)   // deterministic synthetic IP for this file
pnFetch(path, { cookie?, ip?, ... })  // redirect: "manual" is forced
pnPostJson(path, body, opts?)
bodyOf(res)                        // JSON if it parses, else text
```

**Always pass `ip: IP`** where `const IP = fileIp(import.meta.url)`.
`lib/rate-limit.ts` keys anonymous buckets off `x-forwarded-for`; sharing one
address across files makes the suite 429 itself. `/api/upload` is the exception
— it keys off the *user* id, so isolation there means a distinct actor.

## session.ts

```ts
makeActor(label, roleSlug?)  // -> { userId, email, cookie, roleSlug } — a real session (User + Session row)
destroyActor(actor)
sweepNamespace()
countNamespaceRows()
```

`roleSlug` is a PLATFORM `Role.slug` from `prisma/seed.ts`, granted as a
platform membership: `SUPER_ADMIN`, `ADMIN`, `CATALOGUE_MANAGER`,
`INVENTORY_MANAGER`, `ORDER_MANAGER`, `DELIVERY_MANAGER`, `CUSTOMER_SUPPORT`,
`MARKETING_MANAGER`, `CONTENT_MANAGER`, `FINANCE_MANAGER`, `ANALYST`.

Omitting `roleSlug` gives a plain customer — **no membership at all**, which is
what every real customer account looks like and the state the admin tier must
prove is rejected.

Make actors in `beforeAll`, destroy in `afterAll`, **one set per file**. Never
share actors across files.

## action.ts

```ts
callAction(file, exportName, args, opts?)
  // -> { res, status, value, error, raw }
resolveAction(file, exportName)   // -> { id, url }; throws if not in manifest
hasAction(file, exportName)       // for test.skipIf
actionsByFile()                   // Map<filename, exportName[]>
isUnauthorized(result)            // guard-rejection shape check
```

`file` is as the manifest records it: `"lib/actions/orders.ts"`.
`args` is the action's argument list: `callAction("lib/actions/cart.ts", "addToCart", [variantId, 2], { cookie })`.

A guard rejection is **HTTP 500 with `error.message` set** ("Unauthorized: sign-in
required", "Forbidden", …) — not a 401/403. Assert on `error.message`, or use
`isUnauthorized()`.

`value` is the action's return value. A successful call has `error === null`.

Actions taking `FormData`/`File` are not callable this way (they need real
`encodeReply` + multipart) — test those through `/api/upload`.

## render.ts

```ts
renderCheck(url, { cookie?, ip? })
  // -> { kind, url, status, html, visible, ... }
explain(result)      // one-line triage string — put it in the assertion message
hasContent(result, min?)
```

`kind` is one of:

| kind | means |
|---|---|
| `"ok"` | rendered, no error row in the flight payload |
| `"redirect"` | 307 + Location, **or** a `NEXT_REDIRECT` digest mid-stream. `.to` holds the target |
| `"not-found"` | `notFound()` fired. `.softened === true` means HTTP was still 200 — a soft 404 |
| `"error"` | a real crash. `.name`, `.message`, `.digest` are populated (dev does not redact) |

**Never assert on raw HTML substrings for error detection.** The not-found
boundary markup is serialised into every page's RSC payload — a substring check
matches everywhere. Use `kind`. Use `.visible` (scripts stripped) only for
positive content assertions.

Standard shape:

```ts
const r = await renderCheck("/shop", { ip: IP });
expect(r.kind, explain(r)).toBe("ok");
expect(hasContent(r)).toBe(true);
```

## routes.ts

```ts
discoverRoutes()      // all 44, globbed from app/**/page.tsx
routesIn("public" | "account" | "admin")
concreteUrl(route)    // substitutes a real id; null when fixture data is missing
BOGUS_ID              // "pntest0does0not0exist"
```

When `concreteUrl` returns null the fixture row does not exist — `test.skip`
with a loud reason. An empty dev catalogue is not a regression.

## Do not run two suites against the same database at once

`sweepNamespace()` deletes **every** `pntest_` row, not just the current run's.
That is deliberate — it is what lets a crashed earlier run get cleaned up — but
it means a second suite running concurrently will delete the first one's actors
mid-test. The symptom is an `(unnamed)` failure, which is bun reporting a
`beforeAll`/`afterAll` hook that threw because the row it was working on
vanished underneath it.

Observed in practice: a full-suite run alongside a single-tier run produced two
such failures, and both tiers passed cleanly when re-run on their own.

If you need genuine parallelism, give each run its own database — `RUN_ID`
namespaces identifiers but the sweep is intentionally broader than one run.

## Rules

- Namespace every row you create (`testId()`), delete it in `afterAll`.
- `Order.user` is Restrict (`schema.prisma:711`) and `SupportTicket.order` is
  Restrict (`:1157`) — delete tickets, then orders, then users. `destroyActor`
  already does this.
- `Product.status` is `"DRAFT" | "PUBLISHED" | "ARCHIVED"`. There is no
  `isActive` on Product (variants have one).
- No Prisma enums anywhere — every status is a plain `String`. Valid values are
  in `lib/constants.ts`.
- Put `explain(r)` or the action's `error.message` in every failure message.
  Bare `expect(x).toBe(y)` failures are unusable for triage.
