import { NextRequest, NextResponse } from "next/server";
import { expireDeliveryDeadlines } from "@/lib/deliveries";

/**
 * Scheduler-invoked clock for deliveries: offers an outlet didn't answer in
 * time move to the next outlet, and deliveries on hold too long are
 * cancelled and refunded. The outlet panel and /admin/deliveries also run it
 * when opened, so it keeps moving between scheduled runs.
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
  const result = await expireDeliveryDeadlines(100);
  return NextResponse.json({ ok: true, ...result });
}

export async function GET(request: NextRequest) {
  return POST(request);
}
