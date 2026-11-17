import { NextRequest, NextResponse } from "next/server";
import { runSettlements } from "@/lib/settlement";
import { prisma } from "@/lib/prisma";
import { ANALYTICS_RETENTION_DAYS } from "@/lib/constants";

/**
 * Daily money run: switches cash on delivery off for partners still owing
 * collected cash after COD_DEBT_DAYS. Partners are paid on request, offline
 * (lib/settlement.ts), so nothing is sent from here.
 *
 * Same shared-secret guard as the other cron routes.
 */
function isAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await runSettlements();
  // Funnel events are only read for recent windows; the daily run trims them.
  const pruned = await prisma.analyticsEvent.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - ANALYTICS_RETENTION_DAYS * 86_400_000) } },
  });
  return NextResponse.json({ ok: true, ...result, eventsPruned: pruned.count });
}

export async function GET(request: NextRequest) {
  return POST(request);
}
