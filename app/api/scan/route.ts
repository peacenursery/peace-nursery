import { NextRequest, NextResponse } from "next/server";
import { recordScan } from "@/lib/in-shop";
import { clientKey, rateLimit } from "@/lib/rate-limit";

/** A QR was scanned in a shop: counts it, and starts the visit its cart belongs to. */
export async function POST(request: NextRequest) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return new NextResponse(null, { status: 403 });
  // Everyone on a shop's Wi-Fi shares an address, so this is roomy.
  const ip = await clientKey();
  if (!rateLimit(`scan:${ip}`, 300, 60_000) || !rateLimit("scan:all", 3000, 60_000)) {
    return new NextResponse(null, { status: 429 });
  }
  const code = ((await request.json().catch(() => null)) as { code?: unknown } | null)?.code;
  if (typeof code !== "string" || code.length > 64) return new NextResponse(null, { status: 400 });
  // One plant, over and over, from one place: not customers.
  if (!rateLimit(`scan:${ip}:${code}`, 30, 10 * 60_000)) return new NextResponse(null, { status: 429 });
  await recordScan(code);
  return new NextResponse(null, { status: 204 });
}
