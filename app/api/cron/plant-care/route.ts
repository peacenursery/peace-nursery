import { NextRequest, NextResponse } from "next/server";
import { sweepPlantCareReminders } from "@/lib/plant-care";

/**
 * Scheduler-invoked watering reminders for My Plants. Point the same
 * scheduler that runs /api/cron/release-reservations at this route; daily is
 * the right cadence, since the shortest allowed interval is one day.
 *
 * Protected by the same shared secret as the reservation sweep — a scheduler
 * has no browser session to present.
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

  const result = await sweepPlantCareReminders();
  return NextResponse.json({ ok: true, ...result });
}

// Some schedulers (Vercel Cron) issue GET requests.
export async function GET(request: NextRequest) {
  return POST(request);
}
