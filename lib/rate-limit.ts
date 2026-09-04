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
