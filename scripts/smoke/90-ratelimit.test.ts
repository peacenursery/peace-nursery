/**
 * lib/rate-limit.ts is an in-process fixed-window Map (rateLimit(key, limit,
 * windowMs)), keyed differently per surface:
 *
 *   - /api/search  -> clientKey(): `ip:<first x-forwarded-for hop>`, falling
 *     back to `ip:<x-real-ip>`, falling back to a per-browser `anon:<uuid>`
 *     cookie (pn_rl_id) when neither header is present. IP-keyed means it is
 *     spoofable with x-forwarded-for — that's the point of the isolation and
 *     cookie-fallback cases below.
 *   - /api/upload  -> userKey(session.user.id): `user:<id>`. Not spoofable by
 *     header, which the "per-user, not per-IP" case below proves directly.
 *
 * Burned buckets are fixed-window, not sliding: a bucket created by these
 * tests self-heals 60s after its first request (bucket.resetAt), so nothing
 * here needs to reset state afterwards. What it DOES need is a key nothing
 * else in the suite — or a concurrent run of this same suite — will ever
 * touch, which is why every case below either uses a suffixed fileIp() (for
 * anonymous/search) or a freshly minted actor (for the per-user upload case)
 * rather than assuming the limiter starts empty.
 */

import { test, expect, describe, beforeAll, afterAll } from "bun:test";
import { pnFetch, pnPostJson, bodyOf, fileIp } from "../harness/net";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { BASE } from "../harness/env";

const IP = fileIp(import.meta.url);

// ---------------------------------------------------------------------------
// /api/search — IP-keyed, 60/min (SEARCH_LIMIT in app/api/search/route.ts)
// ---------------------------------------------------------------------------

describe("GET /api/search rate limit (60/min, IP-keyed)", () => {
  test(
    "requests 1..60 -> 200, request 61 -> 429 with {error:\"Too many requests\"}",
    async () => {
      // Dedicated sacrificial address (suffix 250) so burning this bucket
      // cannot collide with the per-file address any other tier/file uses,
      // or with the isolation/cookie cases in this same file.
      const burnIp = fileIp(import.meta.url, 250);

      // ?discover=1 hits the same rateLimit() gate as a real search (see
      // app/api/search/route.ts) but is read-only — no SearchQuery row, no
      // product query — so burning 60 of these leaves nothing to clean up.
      let firstBlockedAt: number | null = null;
      for (let i = 1; i <= 61; i++) {
        const res = await pnFetch("/api/search?discover=1", { ip: burnIp });
        if (i <= 60) {
          expect(res.status, `request ${i} (expected 200, within the 60/min budget)`).toBe(200);
          await res.text();
        } else {
          firstBlockedAt = i;
          const body = await bodyOf(res);
          expect(res.status, `request ${i}: expected 429, got ${res.status}: ${JSON.stringify(body)}`).toBe(429);
          expect(body, `request ${i} body`).toEqual({ error: "Too many requests" });
        }
      }
      expect(firstBlockedAt).toBe(61);
    },
    120_000,
  );

  test("a different IP is unaffected by the burned bucket (bucket isolation)", async () => {
    // suffix 251: same file, deliberately NOT the address just exhausted above.
    const freshIp = fileIp(import.meta.url, 251);
    const res = await pnFetch("/api/search?discover=1", { ip: freshIp });
    const body = await bodyOf(res);
    expect(res.status, `expected 200 on an untouched IP, got ${res.status}: ${JSON.stringify(body)}`).toBe(200);
  });

  test("a request with no x-forwarded-for is still keyed to a stable caller", async () => {
    // Raw fetch, not pnFetch, because this case needs x-forwarded-for ABSENT
    // and pnFetch only sets it when an `ip` option is passed — spelling it out
    // here makes the omission impossible to mistake for an oversight.
    //
    // This was originally written to assert the `anon:${await anonId()}`
    // fallback (lib/rate-limit.ts:94) mints a pn_rl_id cookie. It does not,
    // and the reason is worth recording: the Next dev server populates an IP
    // header on every request, so clientKey() returns `ip:…` and never reaches
    // anonId(). Measured directly — 65 anonymous requests carrying neither an
    // x-forwarded-for nor a stored cookie still shared one bucket and 429'd,
    // which is only possible if the key came from a header.
    //
    // So the pn_rl_id branch is effectively unreachable behind this runtime.
    // That is not a defect — per-IP limiting is what it should fall back to —
    // but it does mean that branch is untested in production shape, and that a
    // deployment where the header really is absent has never been exercised.
    const res = await fetch(`${BASE}/api/search?discover=1`, { redirect: "manual" });
    const setCookie = res.headers.get("set-cookie") ?? "";

    expect(res.status, `expected 200, got ${res.status}; set-cookie: ${setCookie}`).toBe(200);

    // Pinned so that if a future runtime DOES stop supplying an IP header, this
    // test fails and points at the branch that has never run.
    expect(
      setCookie.includes("pn_rl_id="),
      `pn_rl_id was set, so clientKey() reached the anon fallback — the runtime has ` +
        `stopped supplying an IP header, and lib/rate-limit.ts:94 is now live and unproven. ` +
        `set-cookie: "${setCookie}"`,
    ).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// /api/upload — USER-keyed, 30/min (UPLOAD_LIMIT in app/api/upload/route.ts)
// ---------------------------------------------------------------------------

describe("POST /api/upload rate limit (30/min, user-keyed)", () => {
  let hog: Actor;
  let other: Actor;

  beforeAll(async () => {
    hog = await makeActor("rluploadhog");
    other = await makeActor("rluploadother");
  });

  afterAll(async () => {
    if (hog) await destroyActor(hog);
    if (other) await destroyActor(other);
  });

  // "reviews" is a CUSTOMER_MEDIA_FOLDERS entry (lib/constants.ts) — any
  // signed-in user, no admin needed. Whether the presigned URL itself
  // succeeds depends on storage being configured in this dev env (see
  // 50-api-contracts.test.ts's note on the same endpoint); that is not what
  // this tier is testing, so every assertion below only cares whether the
  // response IS or IS NOT the rate limiter's 429, never the 200-vs-500 split.
  function body(n: number) {
    return {
      filename: `rl-${n}.jpg`,
      contentType: "image/jpeg",
      folder: "reviews",
      size: 1024,
    };
  }

  test(
    "actor A: 30 uploads allowed even while spoofing x-forwarded-for, 31st -> 429",
    async () => {
      let firstBlockedAt: number | null = null;
      for (let i = 1; i <= 31; i++) {
        // A fresh, different x-forwarded-for on every single request. If the
        // limiter were (wrongly) IP-keyed here the way /api/search is, this
        // would defeat it completely and every one of the 31 would come back
        // 200/500 — never 429. Proving 31 DOES still 429 proves the key is
        // the user id, not this header.
        const res = await pnPostJson(`/api/upload`, body(i), {
          ip: `10.99.${i}.1`,
          cookie: hog.cookie,
        });
        if (i <= 30) {
          expect(
            res.status,
            `request ${i} (expected NOT rate-limited, i.e. not 429; within the 30/min budget)`,
          ).not.toBe(429);
          await res.text();
        } else {
          firstBlockedAt = i;
          const respBody = await bodyOf(res);
          expect(
            res.status,
            `request ${i}: expected 429, got ${res.status}: ${JSON.stringify(respBody)}`,
          ).toBe(429);
          expect(respBody, `request ${i} body`).toEqual({ error: "Too many uploads" });
        }
      }
      expect(firstBlockedAt).toBe(31);
    },
    120_000,
  );

  test("actor B is unaffected by actor A's burned bucket (per-user, not global)", async () => {
    const res = await pnPostJson(`/api/upload`, body(0), { ip: IP, cookie: other.cookie });
    const respBody = await bodyOf(res);
    expect(
      res.status,
      `expected actor B NOT rate-limited, got ${res.status}: ${JSON.stringify(respBody)}`,
    ).not.toBe(429);
  });
});
