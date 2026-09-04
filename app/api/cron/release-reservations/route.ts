import { NextRequest, NextResponse } from "next/server";
import { sweepStaleReservations } from "@/lib/inventory-reservation";

/**
 * Scheduler-invoked sweep: release inventory reservations held by PENDING
 * orders older than RESERVATION_TIMEOUT_MINUTES and cancel those orders
 * (docs/REMAINING_FEATURES.md §2.5). Point Vercel Cron / Railway Cron /
 * any external scheduler at this route.
 *
 * Protected by a shared secret rather than session auth — a scheduler has
 * no browser session to present. Set CRON_SECRET in the environment and
 * configure the caller to send `Authorization: Bearer <CRON_SECRET>`.
 */
function isAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false; // never allow an unconfigured route to run open
  const header = request.headers.get("authorization");
  return header === `Bearer ${secret}`;
}

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const released = await sweepStaleReservations();
  return NextResponse.json({ ok: true, released });
}

// Some schedulers (Vercel Cron) issue GET requests.
export async function GET(request: NextRequest) {
  return POST(request);
}
