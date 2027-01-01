import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clientKey, rateLimit } from "@/lib/rate-limit";

/**
 * WhatsApp delivery reports (Meta, field `messages`). Meta accepts a message
 * first and may drop it later; only this webhook says so, and why. Failures go
 * to MessageLog with the phone's last four digits. Customers' own messages
 * arrive here too and are ignored.
 */

// Not a secret: it only answers Meta's "is this your URL?" check. Reports are
// trusted by their signature.
const VERIFY_TOKEN = "peace-nursery";

type Status = {
  status?: string;
  recipient_id?: string;
  errors?: { code?: number; title?: string; error_data?: { details?: string } }[];
};
type Report = { entry?: { changes?: { value?: { statuses?: Status[] } }[] }[] };

export function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const challenge = q.get("hub.challenge") ?? "";
  if (q.get("hub.mode") !== "subscribe" || q.get("hub.verify_token") !== VERIFY_TOKEN || !/^\w{1,100}$/.test(challenge)) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  return new NextResponse(challenge, { headers: { "content-type": "text/plain" } });
}

export async function POST(request: NextRequest) {
  if (!rateLimit(`whatsappWebhook:${await clientKey()}`, 600, 60_000)) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }
  const body = await request.text();
  const secret = process.env.WHATSAPP_APP_SECRET;
  const expected = Buffer.from(`sha256=${createHmac("sha256", secret ?? "").update(body).digest("hex")}`);
  const actual = Buffer.from(request.headers.get("x-hub-signature-256") ?? "");
  if (!secret || expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  let report: Report;
  try {
    report = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "Malformed request body" }, { status: 400 });
  }

  const statuses = (report?.entry ?? []).flatMap((e) => e.changes ?? []).flatMap((c) => c.value?.statuses ?? []);
  for (const s of statuses) {
    const to = `…${String(s.recipient_id ?? "").slice(-4)}`;
    if (s.status !== "failed") {
      console.info(`[whatsapp] ${s.status} ${to}`);
      continue;
    }
    const e = s.errors?.[0];
    const error = `${e?.code ?? "?"} ${e?.title ?? "failed"}: ${e?.error_data?.details ?? ""}`.slice(0, 300);
    console.error(`[whatsapp] not delivered ${to}: ${error}`);
    await prisma.messageLog.create({ data: { channel: "WHATSAPP", to, template: "DELIVERY_REPORT", status: "FAILED", error } });
  }
  return NextResponse.json({ ok: true });
}
