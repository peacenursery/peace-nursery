import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Scheduled routes send `Authorization: Bearer <CRON_SECRET>`. Compared in
 * constant time (over hashes, so the lengths match) — `===` stops at the
 * first wrong character and leaks how much of a guess was right.
 */
export function cronAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const digest = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`));
}
