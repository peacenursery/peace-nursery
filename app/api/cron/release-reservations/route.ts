import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { cronAuthorized } from "@/lib/cron-auth";
import { sweepStaleReservations } from "@/lib/inventory-reservation";

/**
 * Scheduler-invoked sweep: release inventory reservations held by PENDING
 * orders older than RESERVATION_TIMEOUT_MINUTES and cancel those orders.
 * Point Vercel Cron / Railway Cron /
 * any external scheduler at this route.
 *
 * Protected by a shared secret rather than session auth — a scheduler has
 * no browser session to present. Set CRON_SECRET in the environment and
 * configure the caller to send `Authorization: Bearer <CRON_SECRET>`.
 */
const isAuthorized = cronAuthorized;

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const released = await sweepStaleReservations();
  // In-shop carts nobody paid for, a day after their visit ended.
  await prisma.shopCart.deleteMany({ where: { status: "OPEN", expiresAt: { lt: new Date(Date.now() - 86_400_000) } } });
  return NextResponse.json({ ok: true, released });
}

// Some schedulers (Vercel Cron) issue GET requests.
export async function GET(request: NextRequest) {
  return POST(request);
}
