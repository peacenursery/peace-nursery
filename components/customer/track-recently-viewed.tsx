"use client";

import { useEffect } from "react";

export const RECENTLY_VIEWED_KEY = "pn-recently-viewed";
const MAX_REMEMBERED = 8;

/**
 * Records that this product page was opened.
 *
 * `RecentlyViewed` has always read `localStorage["pn-recently-viewed"]` and
 * nothing has ever written it, so the rail could not appear no matter what a
 * visitor did. This is the missing half.
 *
 * Renders nothing. It writes in an effect rather than during render because
 * `localStorage` does not exist on the server, and it never calls `setState`,
 * so it does not trip the React Compiler rule that bans state updates in an
 * effect body.
 */
export function TrackRecentlyViewed({ slug }: { slug: string }) {
  useEffect(() => {
    if (!slug) return;

    try {
      const raw = window.localStorage.getItem(RECENTLY_VIEWED_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      const previous = Array.isArray(parsed)
        ? parsed.filter((s): s is string => typeof s === "string")
        : [];

      // Most recent first, no duplicates, bounded.
      const next = [slug, ...previous.filter((s) => s !== slug)].slice(
        0,
        MAX_REMEMBERED
      );

      window.localStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(next));
    } catch {
      // Private browsing, a full quota, or storage disabled entirely. Losing
      // a browsing convenience is not worth an error boundary.
    }
  }, [slug]);

  return null;
}
