import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { idSchema } from "@/lib/validation";
import { ANALYTICS_EVENTS } from "@/lib/constants";

/**
 * Storefront funnel events (PRD §13): product views, cart additions and
 * checkout starts, sent by navigator.sendBeacon. Purchases aren't sent —
 * paid orders are already in the database. Anonymous on purpose: counts
 * are all the funnel needs.
 */
export async function POST(request: NextRequest) {
  // Beacons come from our own pages; a browser on another site says so.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return new NextResponse(null, { status: 403 });
  // A page view or two a second is a fast shopper; more is a script. The
  // global ceiling holds when the per-client key is spread over many IPs.
  if (!rateLimit(`events:${await clientKey()}`, 120, 60_000) || !rateLimit("events:all", 3000, 60_000)) {
    return new NextResponse(null, { status: 429 });
  }

  const body = (await request.json().catch(() => null)) as { name?: unknown; productId?: unknown } | null;
  const name = body?.name;
  if (typeof name !== "string" || !(ANALYTICS_EVENTS as readonly string[]).includes(name)) {
    return NextResponse.json({ error: "Unknown event" }, { status: 400 });
  }
  const productId = idSchema.safeParse(body?.productId);
  await prisma.analyticsEvent.create({ data: { name, productId: productId.success ? productId.data : null } });
  return new NextResponse(null, { status: 204 });
}
