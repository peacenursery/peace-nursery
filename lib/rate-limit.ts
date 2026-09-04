/**
 * Minimal in-process, fixed-window rate limiter.
 *
 * Deliberately not Redis: this app runs as a single Next.js server process
 * and the actions it guards (anonymous pincode/location lookups) only need
 * "stop obvious abuse from costing Maps API calls," not distributed,
 * multi-instance-consistent limiting. An in-memory Map is proportionate.
 *
 * Not a security boundary — a determined attacker can rotate IPs — but it
 * caps the cost of the common case (one visitor, one browser, hammering
 * "Check delivery" or reloading a page with an unresolvable pincode cookie).
 */

import { cookies, headers } from "next/headers";

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

let opsSinceSweep = 0;
const SWEEP_EVERY = 500;

function sweep(now: number) {
  for (const [key, bucket] of buckets) {
    if (now >= bucket.resetAt) buckets.delete(key);
  }
}

/**
 * Returns true if the call under `key` is allowed, false if the caller has
 * exceeded `limit` calls within the trailing `windowMs` window.
 */
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();

  opsSinceSweep += 1;
  if (opsSinceSweep >= SWEEP_EVERY) {
    opsSinceSweep = 0;
    sweep(now);
  }

  const bucket = buckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

// ─── Caller identity ─────────────────────────
// Shared so every limited surface keys off the same notion of "who", rather
// than each one inventing its own and drifting.

const ANON_ID_COOKIE = "pn_rl_id";
const ANON_ID_MAX_AGE = 60 * 60 * 24; // 1 day — just needs to outlive a burst

/**
 * Opaque per-browser id, issued on demand.
 *
 * Needed because the fallback identity has to work when no proxy sets
 * x-forwarded-for/x-real-ip — the dev server, or any deployment not behind a
 * header-setting proxy. Without it every such visitor shares one literal
 * "unknown" bucket and a single limit throttles the entire site, which is
 * worse than having no limiter at all.
 *
 * Setting a cookie is only legal in a Server Function or Route Handler, which
 * is where all callers of this live.
 */
async function anonId(): Promise<string> {
  const store = await cookies();
  const existing = store.get(ANON_ID_COOKIE)?.value;
  if (existing) return existing;

  const id = crypto.randomUUID();
  store.set(ANON_ID_COOKIE, id, {
    maxAge: ANON_ID_MAX_AGE,
    sameSite: "lax",
    path: "/",
    httpOnly: true,
  });
  return id;
}

/** Best available caller identity: real client IP, else a per-browser id. */
export async function clientKey(): Promise<string> {
  const store = await headers();
  const forwarded = store.get("x-forwarded-for");
  if (forwarded) return `ip:${forwarded.split(",")[0]!.trim()}`;
  const realIp = store.get("x-real-ip");
  if (realIp) return `ip:${realIp}`;
  return `anon:${await anonId()}`;
}

/**
 * Identity for surfaces that require a session. A user id cannot be rotated
 * the way an IP can, so it is the stronger key where one is available —
 * which matters most for coupon guessing.
 */
export function userKey(userId: string): string {
  return `user:${userId}`;
}
