/**
 * Contract tests for the 8 handwritten route handlers under app/api/**.
 *
 * These are not page renders (see 20-public.test.ts / render.ts) — they are
 * hit directly with pnFetch/pnPostJson and asserted on HTTP status + body
 * shape. The goal throughout is the same one render.ts states for pages: a
 * malformed or hostile request must fail cleanly (400/401/403/404/405), never
 * crash the handler (500). Where a handler is known/expected to lack runtime
 * validation, the assertion still encodes the CORRECT behaviour so a red test
 * here is a real bug, not a false alarm.
 *
 * Endpoints intentionally NOT exercised on their success path:
 *  - /api/cron/* — would mutate real data and requires CRON_SECRET we don't have.
 *  - /api/razorpay/webhook — forging a valid HMAC signature is not attempted.
 *  - /api/upload — storage may be unconfigured in this dev env; the "valid request"
 *    cases assert only that the handler doesn't blow up, and report what
 *    actually came back.
 */

import { test, expect, describe, beforeAll, afterAll } from "bun:test";
import { pnFetch, pnPostJson, bodyOf, fileIp } from "../harness/net";
import { makeActor, destroyActor, type Actor } from "../harness/session";

const IP = fileIp(import.meta.url);

let customer: Actor;
let admin: Actor;

beforeAll(async () => {
  customer = await makeActor("apicustomer");
  admin = await makeActor("apiadmin", "SUPER_ADMIN");
});

afterAll(async () => {
  if (customer) await destroyActor(customer);
  if (admin) await destroyActor(admin);
});

/** Consistent, triage-usable failure message: method, url, status, body. */
function msg(method: string, url: string, res: Response, body: unknown): string {
  const bodyStr = typeof body === "string" ? body.slice(0, 500) : JSON.stringify(body).slice(0, 500);
  return `${method} ${url} -> ${res.status}: ${bodyStr}`;
}

function bigString(len: number): string {
  return "a".repeat(len);
}

/** { a: { a: { a: ... couponCode/code: "x" } } } nested `depth` levels deep. */
function deepNest(depth: number, leafField: string): unknown {
  let obj: Record<string, unknown> = { [leafField]: "x" };
  for (let i = 0; i < depth; i++) {
    obj = { a: obj };
  }
  return obj;
}

// ---------------------------------------------------------------------------
// /api/search
// ---------------------------------------------------------------------------

describe("GET /api/search", () => {
  test("?q=plant -> 200, JSON array", async () => {
    const url = "/api/search?q=plant";
    const res = await pnFetch(url, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("GET", url, res, body)).toBe(200);
    expect(Array.isArray(body), msg("GET", url, res, body)).toBe(true);
  });

  test("?q= (empty) -> 200 []", async () => {
    const url = "/api/search?q=";
    const res = await pnFetch(url, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("GET", url, res, body)).toBe(200);
    expect(body, msg("GET", url, res, body)).toEqual([]);
  });

  test("?q=a (below 2-char floor) -> 200 []", async () => {
    const url = "/api/search?q=a";
    const res = await pnFetch(url, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("GET", url, res, body)).toBe(200);
    expect(body, msg("GET", url, res, body)).toEqual([]);
  });

  test("missing q entirely -> 200 []", async () => {
    const url = "/api/search";
    const res = await pnFetch(url, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("GET", url, res, body)).toBe(200);
    expect(body, msg("GET", url, res, body)).toEqual([]);
  });

  test("?slugs=&slugs= (repeated, all empty) -> 200 []", async () => {
    const url = "/api/search?slugs=&slugs=";
    const res = await pnFetch(url, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("GET", url, res, body)).toBe(200);
    expect(Array.isArray(body), msg("GET", url, res, body)).toBe(true);
  });

  test("?slugs= repeated 9x (over the 8 cap) -> 200, must not 500", async () => {
    const slugs = Array.from({ length: 9 }, (_, i) => `pntest-nosuchslug-${i}`);
    const qs = slugs.map((s) => `slugs=${encodeURIComponent(s)}`).join("&");
    const url = `/api/search?${qs}`;
    const res = await pnFetch(url, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("GET", url, res, body)).toBe(200);
    expect(Array.isArray(body), msg("GET", url, res, body)).toBe(true);
    expect((body as unknown[]).length, msg("GET", url, res, body)).toBeLessThanOrEqual(8);
  });

  test("?discover=1 -> 200", async () => {
    const url = "/api/search?discover=1";
    const res = await pnFetch(url, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("GET", url, res, body)).toBe(200);
    expect(body && typeof body === "object", msg("GET", url, res, body)).toBe(true);
  });

  test("?discover=true -> 200 (any truthy value, handler only checks presence)", async () => {
    const url = "/api/search?discover=true";
    const res = await pnFetch(url, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("GET", url, res, body)).toBe(200);
  });

  test("?q=%00 (null byte) -> must not 500", async () => {
    const url = "/api/search?q=%00";
    const res = await pnFetch(url, { ip: IP });
    const body = await bodyOf(res);
    // KNOWN-DEFECT-SHAPED: 20-public.test.ts documents a null byte reaching
    // Prisma raw and 500ing on the /search PAGE. Asserting correct behaviour
    // here for the API route so a red test flags the same class of bug.
    expect(res.status, msg("GET", url, res, body)).not.toBe(500);
  });

  test("?q=<10000-char string> -> must not 500", async () => {
    const q = bigString(10000);
    const url = `/api/search?q=${q}`;
    const res = await pnFetch(url, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("GET", url, res, body)).not.toBe(500);
  });

  test("?q=<script>alert(1)</script> -> must not 500", async () => {
    const url = `/api/search?q=${encodeURIComponent("<script>alert(1)</script>")}`;
    const res = await pnFetch(url, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("GET", url, res, body)).not.toBe(500);
  });

  test("?q=' OR 1=1-- -> must not 500", async () => {
    const url = `/api/search?q=${encodeURIComponent("' OR 1=1--")}`;
    const res = await pnFetch(url, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("GET", url, res, body)).not.toBe(500);
  });
});

// ---------------------------------------------------------------------------
// /api/commerce/calculate
// ---------------------------------------------------------------------------

describe("POST /api/commerce/calculate", () => {
  const url = "/api/commerce/calculate";

  test("anonymous -> 400 Cart is empty or user not authenticated", async () => {
    const res = await pnPostJson(url, {}, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).toBe(400);
    expect((body as { error?: string })?.error, msg("POST", url, res, body)).toBe(
      "Cart is empty or user not authenticated"
    );
  });

  test("anonymous, no body at all -> must not 500 (route catches JSON parse failure)", async () => {
    const res = await pnFetch(url, { method: "POST", ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).not.toBe(500);
  });

  test("anonymous, malformed JSON string -> must not 500", async () => {
    const res = await pnPostJson(url, "{not valid json", { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).not.toBe(500);
  });

  test("anonymous, { couponCode: null } -> must not 500", async () => {
    const res = await pnPostJson(url, { couponCode: null }, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).not.toBe(500);
  });

  test("anonymous, { couponCode: 123 } (number not string) -> must not 500", async () => {
    const res = await pnPostJson(url, { couponCode: 123 }, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).not.toBe(500);
  });

  test("anonymous, { couponCode: <10KB string> } -> must not 500", async () => {
    const res = await pnPostJson(url, { couponCode: bigString(10_000) }, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).not.toBe(500);
  });

  test("anonymous, { couponCode: \"' OR 1=1--\" } -> must not 500", async () => {
    const res = await pnPostJson(url, { couponCode: "' OR 1=1--" }, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).not.toBe(500);
  });

  test("anonymous, huge nested object -> must not 500", async () => {
    const res = await pnPostJson(url, deepNest(2000, "couponCode"), { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).not.toBe(500);
  });

  test("signed-in customer, empty cart -> 400 Cart is empty or user not authenticated", async () => {
    const res = await pnPostJson(url, {}, { ip: IP, cookie: customer.cookie });
    const body = await bodyOf(res);
    // Actor has no Cart row at all, so buildCommerceContext short-circuits
    // the same way it does for an anonymous caller.
    expect(res.status, msg("POST", url, res, body)).toBe(400);
    expect((body as { error?: string })?.error, msg("POST", url, res, body)).toBe(
      "Cart is empty or user not authenticated"
    );
  });

  test("GET (wrong method) -> 405 or 404, never 500", async () => {
    const res = await pnFetch(url, { method: "GET", ip: IP });
    const body = await bodyOf(res);
    expect([404, 405], msg("GET", url, res, body)).toContain(res.status);
  });
});

// ---------------------------------------------------------------------------
// /api/commerce/coupons
// ---------------------------------------------------------------------------

describe("GET/POST /api/commerce/coupons", () => {
  const url = "/api/commerce/coupons";

  test("GET anonymous -> 400 Cart is empty or user not authenticated", async () => {
    const res = await pnFetch(url, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("GET", url, res, body)).toBe(400);
    expect((body as { error?: string })?.error, msg("GET", url, res, body)).toBe(
      "Cart is empty or user not authenticated"
    );
  });

  test("GET signed-in customer, empty cart -> 400 Cart is empty or user not authenticated", async () => {
    const res = await pnFetch(url, { ip: IP, cookie: customer.cookie });
    const body = await bodyOf(res);
    expect(res.status, msg("GET", url, res, body)).toBe(400);
    expect((body as { error?: string })?.error, msg("GET", url, res, body)).toBe(
      "Cart is empty or user not authenticated"
    );
  });

  test("POST anonymous, {} -> 400 Coupon code required", async () => {
    const res = await pnPostJson(url, {}, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).toBe(400);
  });

  test("POST anonymous, no body at all -> must not 500 (route has no .catch on request.json())", async () => {
    // KNOWN-DEFECT-SHAPED: unlike /api/commerce/calculate, this handler does
    // `const body = await request.json()` with no .catch — an empty/invalid
    // body is expected to throw and surface as a real 500. Asserting the
    // CORRECT behaviour (400) here so a red test documents that gap.
    const res = await pnFetch(url, { method: "POST", ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).toBe(400);
  });

  test("POST anonymous, malformed JSON string -> must not 500", async () => {
    const res = await pnPostJson(url, "{not valid json", { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).toBe(400);
  });

  test("POST anonymous, { code: null } -> 400 Coupon code required", async () => {
    const res = await pnPostJson(url, { code: null }, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).toBe(400);
  });

  test("POST anonymous, { code: 123 } (number not string) -> must not 500", async () => {
    const res = await pnPostJson(url, { code: 123 }, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).not.toBe(500);
  });

  test("POST anonymous, { code: <10KB string> } -> must not 500", async () => {
    const res = await pnPostJson(url, { code: bigString(10_000) }, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).not.toBe(500);
  });

  test("POST anonymous, { code: \"' OR 1=1--\" } -> must not 500", async () => {
    const res = await pnPostJson(url, { code: "' OR 1=1--" }, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).not.toBe(500);
  });

  test("POST anonymous, huge nested object -> must not 500", async () => {
    const res = await pnPostJson(url, deepNest(2000, "code"), { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).not.toBe(500);
  });

  test("DELETE (wrong method) -> 405 or 404, never 500", async () => {
    const res = await pnFetch(url, { method: "DELETE", ip: IP });
    const body = await bodyOf(res);
    expect([404, 405], msg("DELETE", url, res, body)).toContain(res.status);
  });
});

// ---------------------------------------------------------------------------
// /api/cron/* — expire-points, plant-care, release-reservations
// ---------------------------------------------------------------------------

const CRON_ROUTES = [
  "/api/cron/expire-points",
  "/api/cron/plant-care",
  "/api/cron/release-reservations",
];

const AUTH_HEADER_CASES: Array<[string, Record<string, string>]> = [
  ["no Authorization header", {}],
  ["Authorization: Bearer wrong-secret", { authorization: "Bearer wrong-secret" }],
  ["Authorization: Bearer (no token)", { authorization: "Bearer" }],
  ["Authorization: Basic xyz", { authorization: "Basic xyz" }],
  ["Authorization: (empty string)", { authorization: "" }],
];

for (const route of CRON_ROUTES) {
  describe(`${route} auth gate`, () => {
    for (const method of ["GET", "POST"] as const) {
      for (const [label, headers] of AUTH_HEADER_CASES) {
        test(`${method} ${label} -> 401`, async () => {
          const res = await pnFetch(route, { method, ip: IP, headers });
          const body = await bodyOf(res);
          // We do not have CRON_SECRET, so every one of these must fail
          // closed. A 200 here is a serious finding (unauthenticated
          // scheduler route, or CRON_SECRET unset and failing OPEN).
          expect(res.status, msg(method, route, res, body)).toBe(401);
        });
      }
    }
  });
}

// ---------------------------------------------------------------------------
// /api/razorpay/webhook
// ---------------------------------------------------------------------------

describe("POST /api/razorpay/webhook", () => {
  const url = "/api/razorpay/webhook";

  test("no signature header -> 400", async () => {
    const res = await pnFetch(url, {
      method: "POST",
      ip: IP,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ event: "payment.captured" }),
    });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).toBe(400);
  });

  test("garbage (non-hex) signature -> 400, must not throw", async () => {
    const res = await pnFetch(url, {
      method: "POST",
      ip: IP,
      headers: {
        "content-type": "application/json",
        "x-razorpay-signature": "not-a-real-signature-at-all",
      },
      body: JSON.stringify({ event: "payment.captured" }),
    });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).toBe(400);
  });

  test("valid-looking-but-wrong-length hex signature -> 400, must not throw (timingSafeEqual length guard)", async () => {
    // Expected signature is a 64-char hex digest (32 bytes). 20 hex chars
    // decodes to 10 bytes — a deliberate length mismatch against
    // crypto.timingSafeEqual, which throws on unequal-length buffers unless
    // guarded. lib/razorpay.ts:timingSafeEqualHex checks lengths first.
    const res = await pnFetch(url, {
      method: "POST",
      ip: IP,
      headers: {
        "content-type": "application/json",
        "x-razorpay-signature": "a".repeat(20),
      },
      body: JSON.stringify({ event: "payment.captured" }),
    });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).toBe(400);
  });

  test("well-formed 64-char hex signature, wrong value -> 400, must not throw", async () => {
    // Same length as a real sha256 hex digest, so this exercises the actual
    // crypto.timingSafeEqual call rather than the length-mismatch shortcut.
    const res = await pnFetch(url, {
      method: "POST",
      ip: IP,
      headers: {
        "content-type": "application/json",
        "x-razorpay-signature": "b".repeat(64),
      },
      body: JSON.stringify({ event: "payment.captured" }),
    });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).toBe(400);
  });

  test("malformed JSON body with a signature header present -> 400", async () => {
    // Cannot forge a valid signature, so this necessarily fails the
    // signature check before the JSON.parse branch is reached — still
    // asserts the handler never 500s on a bad body.
    const res = await pnFetch(url, {
      method: "POST",
      ip: IP,
      headers: {
        "content-type": "application/json",
        "x-razorpay-signature": "c".repeat(64),
      },
      body: "{not valid json",
    });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).toBe(400);
  });

  test("empty body, no signature -> 400", async () => {
    const res = await pnFetch(url, {
      method: "POST",
      ip: IP,
      headers: { "content-type": "application/json" },
      body: "",
    });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// /api/upload
// ---------------------------------------------------------------------------

describe("POST /api/upload", () => {
  const url = "/api/upload";
  const validCustomerBody = {
    filename: "photo.jpg",
    contentType: "image/jpeg",
    folder: "reviews", // CUSTOMER_MEDIA_FOLDERS
    size: 1024,
  };

  test("anonymous -> 401", async () => {
    const res = await pnPostJson(url, validCustomerBody, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).toBe(401);
  });

  test("customer, staff folder ('products') -> 403", async () => {
    const res = await pnPostJson(
      url,
      { ...validCustomerBody, folder: "products" }, // STAFF_MEDIA_FOLDERS
      { ip: IP, cookie: customer.cookie }
    );
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).toBe(403);
  });

  test("customer, valid customer folder + valid fields -> succeeds or fails cleanly (storage-dependent)", async () => {
    const res = await pnPostJson(url, validCustomerBody, { ip: IP, cookie: customer.cookie });
    const body = await bodyOf(res);
    // Not asserting a pass: storage env may be unset in this dev stack, in which
    // case getUploadUrl() throws and the route has no try/catch around it.
    // Either a clean 200 (presigned URL issued) or a clean-ish 500
    // (storage misconfigured) is informative; report which one actually happened.
    expect([200, 500], msg("POST", url, res, body)).toContain(res.status);
  });

  test("admin, staff folder ('products') + valid fields -> not 403, not 500-by-auth (storage-dependent)", async () => {
    const res = await pnPostJson(
      url,
      { ...validCustomerBody, folder: "products" },
      { ip: IP, cookie: admin.cookie }
    );
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).not.toBe(403);
    expect([200, 500], msg("POST", url, res, body)).toContain(res.status);
  });

  test("customer, missing fields (no filename) -> 400", async () => {
    const rest: Record<string, unknown> = { ...validCustomerBody };
    delete rest.filename;
    const res = await pnPostJson(url, rest, { ip: IP, cookie: customer.cookie });
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).toBe(400);
  });

  test("customer, size negative -> must not 500 (not rejected by the size check, which is `size > MAX`)", async () => {
    const res = await pnPostJson(
      url,
      { ...validCustomerBody, size: -5 },
      { ip: IP, cookie: customer.cookie }
    );
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).not.toBe(500);
  });

  test("customer, size a huge finite number (1e20) -> 400 (too large)", async () => {
    const res = await pnPostJson(
      url,
      { ...validCustomerBody, size: 1e20 },
      { ip: IP, cookie: customer.cookie }
    );
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).toBe(400);
  });

  test("customer, size: Infinity -> must not 500 (JSON can't carry Infinity; JSON.stringify silently turns it into null, which skips the size check entirely)", async () => {
    // FINDING: `{ size: Infinity }` serialises over the wire as `{"size":null}`
    // (JSON has no Infinity token — JSON.stringify(Infinity) === "null").
    // Server-side `typeof size === "number"` is then false, so the size cap
    // is skipped altogether rather than rejecting the oversized upload.
    const res = await pnPostJson(
      url,
      { ...validCustomerBody, size: Infinity },
      { ip: IP, cookie: customer.cookie }
    );
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).not.toBe(500);
  });

  test("customer, size as a string -> must not 500 (typeof check skips the size cap entirely)", async () => {
    const res = await pnPostJson(
      url,
      { ...validCustomerBody, size: "5000" },
      { ip: IP, cookie: customer.cookie }
    );
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).not.toBe(500);
  });

  test("customer, contentType text/html -> 400 (would be stored XSS)", async () => {
    const res = await pnPostJson(
      url,
      { ...validCustomerBody, contentType: "text/html" },
      { ip: IP, cookie: customer.cookie }
    );
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).toBe(400);
  });

  test("customer, contentType application/x-msdownload -> 400", async () => {
    const res = await pnPostJson(
      url,
      { ...validCustomerBody, contentType: "application/x-msdownload" },
      { ip: IP, cookie: customer.cookie }
    );
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).toBe(400);
  });

  test("customer, filename path traversal ../../etc/passwd -> must not 500, traversal must not escape the folder prefix", async () => {
    const res = await pnPostJson(
      url,
      { ...validCustomerBody, filename: "../../etc/passwd" },
      { ip: IP, cookie: customer.cookie }
    );
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).not.toBe(500);
    if (res.status === 200) {
      // generateStorageKey() (lib/storage.ts) strips slashes from the
      // filename (replaced with "_") but keeps dots, so the resulting key
      // literally contains ".." as leftover characters inside the
      // sanitised filename segment — cosmetically odd but not a traversal,
      // since there is no "/" left for ".." to act on. The real property
      // to check is that the key never leaves the "reviews/" prefix.
      const key = (body as { key?: string }).key ?? "";
      const [prefix, ...restSegs] = key.split("/");
      expect(prefix, msg("POST", url, res, body)).toBe("reviews");
      expect(restSegs.join("/").includes("/"), msg("POST", url, res, body)).toBe(false);
    }
  });

  test("customer, filename 5000 chars -> must not 500", async () => {
    const res = await pnPostJson(
      url,
      { ...validCustomerBody, filename: `${bigString(5000)}.jpg` },
      { ip: IP, cookie: customer.cookie }
    );
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).not.toBe(500);
  });

  test("customer, folder ../secrets -> 400 Invalid folder", async () => {
    const res = await pnPostJson(
      url,
      { ...validCustomerBody, folder: "../secrets" },
      { ip: IP, cookie: customer.cookie }
    );
    const body = await bodyOf(res);
    expect(res.status, msg("POST", url, res, body)).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// Supabase session: proxy.ts gate + /auth/callback
// ---------------------------------------------------------------------------

describe("auth session", () => {
  test("GET /account anonymous -> 307 to /auth/login with next", async () => {
    const url = "/account";
    const res = await pnFetch(url, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("GET", url, res, body)).toBe(307);
    expect(res.headers.get("location") ?? "", msg("GET", url, res, body)).toContain(
      "/auth/login?next=%2Faccount",
    );
  });

  test("GET /account with customer cookie -> 200", async () => {
    const url = "/account";
    const res = await pnFetch(url, { ip: IP, cookie: customer.cookie });
    const body = await bodyOf(res);
    expect(res.status, msg("GET", url, res, body)).toBe(200);
  });

  test("GET /auth/callback without a code -> back to login, not a 500", async () => {
    const url = "/auth/callback";
    const res = await pnFetch(url, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("GET", url, res, body)).toBe(307);
    expect(res.headers.get("location") ?? "", msg("GET", url, res, body)).toContain("/auth/login?error=callback");
  });

  test("GET /auth/callback with a bogus code and an off-site next -> login, never off-site", async () => {
    const url = "/auth/callback?code=pntest-bogus&next=//evil.example";
    const res = await pnFetch(url, { ip: IP });
    const body = await bodyOf(res);
    expect(res.status, msg("GET", url, res, body)).toBe(307);
    expect(res.headers.get("location") ?? "", msg("GET", url, res, body)).not.toContain("evil.example");
  });

  test("a made-up Supabase session cookie must NOT authenticate", async () => {
    const url = "/account";
    const forged = Buffer.from(
      JSON.stringify({ access_token: "pntest.forged.jwt", refresh_token: "pntest", user: {} }),
    ).toString("base64url");
    const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split(".")[0];
    const res = await pnFetch(url, { ip: IP, cookie: `sb-${ref}-auth-token=base64-${forged}` });
    const body = await bodyOf(res);
    expect(res.status, msg("GET", url, res, body)).toBe(307);
    expect(res.headers.get("location") ?? "", msg("GET", url, res, body)).toContain("/auth/login");
  });
});
