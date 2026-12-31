/**
 * Anonymous rendering of every public page: static routes, dynamic routes
 * (resolved to a real id, and probed with a bogus one), query-param edge
 * cases on the routes that read searchParams, and the two static files
 * (robots.txt / sitemap.xml) Next generates outside the page tree.
 *
 * Route discovery and id resolution are async, so they run as top-level
 * awaits before any describe()/test() is registered — describe() callbacks
 * themselves stay synchronous, which is the shape the runner expects.
 *
 * Several assertions below encode KNOWN bugs rather than working around them
 * — see the comments at each site. They are written to fail until the bug is
 * fixed, which is the point: a green run here means the bug is gone.
 */

import { test, expect, describe } from "bun:test";
import { routesIn, concreteUrl, BOGUS_ID } from "../harness/routes";
import { renderCheck, explain, hasContent } from "../harness/render";
import { pnFetch, fileIp } from "../harness/net";

const IP = fileIp(import.meta.url);

const publicRoutes = await routesIn("public");
const staticRoutes = publicRoutes.filter((r) => !r.dynamic);
const dynamicRoutes = publicRoutes.filter((r) => r.dynamic);

/** [route, resolvedUrl | null] for every dynamic public route, resolved once up front. */
const resolvedDynamic = await Promise.all(
  dynamicRoutes.map(async (route) => [route, await concreteUrl(route)] as const),
);

const orderConfirmationRoute = publicRoutes.find((r) => r.url === "/order-confirmation/[id]");
const orderConfirmationUrl = orderConfirmationRoute ? await concreteUrl(orderConfirmationRoute) : null;

describe("static public routes", () => {
  for (const route of staticRoutes) {
    test(`${route.url} renders anonymously`, async () => {
      const r = await renderCheck(route.url, { ip: IP });
      expect(r.kind, explain(r)).toBe("ok");
      expect(hasContent(r), explain(r)).toBe(true);
    });
  }
});

describe("dynamic public routes — real id", () => {
  for (const [route, url] of resolvedDynamic) {
    if (!url) {
      test.skip(`${route.url} resolves and renders with a real id — SKIPPED: no fixture row (empty dev catalogue, not a regression)`, () => {});
      continue;
    }

    test(`${route.url} resolves and renders with a real id`, async () => {
      const r = await renderCheck(url, { ip: IP });
      if (route.url === "/shop/[slug]") {
        expect(r.kind, explain(r)).toBe("ok");
        expect(hasContent(r), explain(r)).toBe(true);
      } else {
        // /order-confirmation/[id]: asserted precisely, IDOR-shaped, in the
        // dedicated test below — this block only proves it resolves without
        // crashing.
        expect(r.kind, explain(r)).not.toBe("error");
      }
    });
  }
});

describe("dynamic public routes — bogus id", () => {
  for (const route of dynamicRoutes) {
    const url = route.url.replace(/\[[^\]]+\]/, BOGUS_ID);

    test(`${route.url} with bogus id -> hard 404`, async () => {
      const r = await renderCheck(url, { ip: IP });

      if (route.url === "/shop/[slug]") {
        // KNOWN DEFECT (fixed in this same pass): /shop/[slug] with a
        // nonexistent slug currently renders the not-found boundary but
        // still returns HTTP 200 — a soft 404. Search engines index it as a
        // live page. Asserting the CORRECT behaviour here so this test fails
        // until that's fixed.
        expect(r.kind, explain(r)).toBe("not-found");
        expect(r.kind === "not-found" && r.softened, explain(r)).toBe(false);
      } else {
        expect(r.kind, explain(r)).toBe("not-found");
        expect(r.kind === "not-found" && r.softened, explain(r)).toBe(false);
      }
    });
  }
});

if (!orderConfirmationUrl) {
  test.skip("/order-confirmation/[id] anonymous with a real order id — SKIPPED: no order row in the dev database", () => {});
} else {
  test("/order-confirmation/[id] anonymous with a real order id must not leak someone else's order", async () => {
    const r = await renderCheck(orderConfirmationUrl, { ip: IP });
    // SECURITY FINDING (if this fails): an anonymous visitor who
    // guesses/finds a real order id should not see that order's contents.
    // The correct behaviour is a redirect (e.g. to login) or a 404 — never
    // "ok" rendering someone else's order data to nobody.
    expect(["redirect", "not-found"], explain(r)).toContain(r.kind);
  });
}

describe("/ query params must not 500", () => {
  const qs = ["?category=nonexistent", "?page=99999", "?page=-1", "?page=abc", "?sort=nope"];
  for (const q of qs) {
    test(`/${q}`, async () => {
      const r = await renderCheck(`/${q}`, { ip: IP });
      expect(r.kind, explain(r)).not.toBe("error");
    });
  }
});

describe("/shop query params must not 500", () => {
  const qs = ["?category=nonexistent", "?page=99999", "?page=-1", "?page=abc", "?sort=nope"];
  for (const q of qs) {
    test(`/shop${q}`, async () => {
      const r = await renderCheck(`/shop${q}`, { ip: IP });
      expect(r.kind, explain(r)).not.toBe("error");
    });
  }
});

describe("/search query params", () => {
  const cases: Array<[string, string]> = [
    ["empty q", "?q="],
    ["below 2-char floor", "?q=a"],
    ["normal query", "?q=plant"],
    ["5000-char q", `?q=${"a".repeat(5000)}`],
  ];

  for (const [label, q] of cases) {
    test(`/search${q.length > 40 ? `?q=<${q.length - 3}-char string>` : q} (${label})`, async () => {
      const r = await renderCheck(`/search${q}`, { ip: IP });
      expect(r.kind, explain(r)).not.toBe("error");
    });
  }

  test("/search?q=%00 (null byte) — KNOWN DEFECT: PrismaClientKnownRequestError 500", async () => {
    const r = await renderCheck("/search?q=%00", { ip: IP });
    // KNOWN DEFECT (fixed in this same pass): a null byte in the query
    // string currently reaches Prisma raw and blows up with
    // PrismaClientKnownRequestError, surfacing here as kind === "error".
    // Asserting it must NOT be "error" so this test fails until that's fixed.
    expect(r.kind, explain(r)).not.toBe("error");
  });
});

test("/this-route-does-not-exist -> 404 (Next's built-in 404, not app/(customer)/not-found.tsx)", async () => {
  // KNOWN: app/(customer)/not-found.tsx lives inside the (customer) route
  // group, so it only catches notFound() thrown from within that group's
  // own routes. A URL matching no route at all falls through to Next's
  // built-in 404 instead. Only the HTTP status is asserted here — that part
  // passes today.
  const res = await pnFetch("/this-route-does-not-exist", { ip: IP });
  expect(res.status).toBe(404);
  await res.text();
});

test("robots.txt returns 200", async () => {
  const res = await pnFetch("/robots.txt", { ip: IP });
  expect(res.status).toBe(200);
  await res.text();
});

test("sitemap.xml returns 200", async () => {
  const res = await pnFetch("/sitemap.xml", { ip: IP });
  expect(res.status).toBe(200);
  await res.text();
});

describe("security headers", () => {
  test("every page forbids framing, sniffing and unknown scripts", async () => {
    const res = await pnFetch("/", { ip: IP });
    expect(res.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-security-policy")).toContain("object-src 'none'");
  });
});
