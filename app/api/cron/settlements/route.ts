import { NextRequest, NextResponse } from "next/server";
import { runSettlements } from "@/lib/settlement";

/**
 * Daily money run (plan §8.3, §8.4): pays partners any balance a delivery's
 * own payout missed (a refused transfer, an adjustment), and switches cash
 * on delivery off for outlets still owing collected cash after
 * COD_DEBT_DAYS. Route releases held transfers by itself.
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
  return NextResponse.json({ ok: true, ...result });
}

export async function GET(request: NextRequest) {
  return POST(request);
}
