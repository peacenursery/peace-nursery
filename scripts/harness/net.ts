/**
 * HTTP helpers.
 *
 * Every request carries a synthetic `x-forwarded-for`, because lib/rate-limit.ts
 * keys anonymous buckets off that header (clientKey(), lib/rate-limit.ts:88-95).
 * Without it the whole suite shares one 60/min bucket and starts 429-ing itself
 * halfway through. Deriving the address from the calling file's name means two
 * files can never collide, and the same file always gets the same address, so a
 * rerun is reproducible.
 */

import { basename } from "node:path";
import { BASE } from "./env";

/**
 * Deterministic private-range address for a test file.
 *
 * `suffix` carves out extra addresses within the file's own /24 — used by the
 * rate-limit tier, which deliberately exhausts a bucket and must not poison the
 * address its sibling tests are using.
 */
export function fileIp(metaUrl: string, suffix = 1): string {
  const name = basename(new URL(metaUrl).pathname);
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `10.${(h >>> 8) & 0xff}.${h & 0xff}.${suffix}`;
}

export type FetchOpts = RequestInit & {
  /** Full cookie header, e.g. an Actor's `.cookie`. */
  cookie?: string;
  /** Overrides the per-file address. */
  ip?: string;
};

/**
 * `redirect: "manual"` is not optional: a server-component redirect() is a 307,
 * and letting fetch follow it would turn "this route bounced me to login" into
 * "this route returned 200" — silently passing every auth test in the suite.
 */
export async function pnFetch(path: string, opts: FetchOpts = {}): Promise<Response> {
  const { cookie, ip, headers, ...rest } = opts;
  return fetch(path.startsWith("http") ? path : BASE + path, {
    redirect: "manual",
    ...rest,
    headers: {
      ...(ip ? { "x-forwarded-for": ip } : {}),
      ...(cookie ? { cookie } : {}),
      ...(headers as Record<string, string> | undefined),
    },
  });
}

/** POST a JSON body. Separate helper because route handlers branch on content-type. */
export async function pnPostJson(path: string, body: unknown, opts: FetchOpts = {}): Promise<Response> {
  return pnFetch(path, {
    ...opts,
    method: "POST",
    headers: { "content-type": "application/json", ...(opts.headers as Record<string, string> | undefined) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** Response body as JSON, or the raw text when it isn't JSON — never throws. */
export async function bodyOf(res: Response): Promise<unknown> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
