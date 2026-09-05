import { NextRequest, NextResponse } from "next/server";
import { sweepExpiredPoints } from "@/lib/loyalty";

/**
 * Scheduler-invoked expiry of Peace Points batches past their date. Daily is
 * ample — points expire on a months-long horizon.
 *
 * Same CRON_SECRET guard as the other scheduled routes.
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

  const result = await sweepExpiredPoints();
  return NextResponse.json({ ok: true, ...result });
}

export async function GET(request: NextRequest) {
  return POST(request);
}
