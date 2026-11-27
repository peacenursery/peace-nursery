import { NextRequest, NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { expireDeliveryDeadlines } from "@/lib/deliveries";

/**
 * Scheduler-invoked clock for deliveries: offers an outlet didn't answer in
 * time move to the next outlet, deliveries on hold too long are cancelled
 * and refunded, and failed deliveries left past FAILED_DELIVERY_MAX_HOURS
 * are taken back and refunded. The outlet panel and /admin/deliveries also run it
 * when opened, so it keeps moving between scheduled runs.
 *
 * Same shared-secret guard as the other cron routes.
 */
const isAuthorized = cronAuthorized;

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
