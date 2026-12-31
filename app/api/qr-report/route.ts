import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/auth-guard";
import { toCsv } from "@/lib/csv";
import { requireOutlet } from "@/lib/outlet-guard";
import { qrFilter, qrReport } from "@/lib/qr-report";

/** The QR report as a spreadsheet: `list=purchases`, else one row per product size. `shop` asks as that shop. */
export async function GET(request: NextRequest) {
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const filter = qrFilter(params);
  let showContact = true;
  try {
    if (params.shop) {
      filter.asShop = true;
      filter.outletId = (await requireOutlet(params.shop, "outlet_earnings", "read")).outlet.id;
    } else {
      const userId = (await auth())?.user?.id;
      if (!userId || !(await hasPermission(userId, "analytics", "read"))) throw new Error("Unauthorized");
      showContact = await hasPermission(userId, "user", "read");
    }
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const report = await qrReport(filter);
  const purchases = params.list === "purchases";
  const body = toCsv(
    purchases
      ? [
          ["when", "shop", "number", "paid", "customer", "contact", "items", "total"],
          ...report.purchases.map((p) => [
            p.at.toISOString(), p.outlet.name, p.number, p.how, p.customer ?? "Walk-in", (showContact && p.contact) || "",
            p.items.map((i) => `${i.quantity} x ${i.name}`).join("; "), p.total.toFixed(2),
          ]),
        ]
      : [
          ["product", "size", "shop", "scans", "added_to_cart", "sold", "sales"],
          ...report.rows.map((r) => [r.product, r.size, r.outlet.name, String(r.scans), String(r.adds), String(r.units), r.revenue.toFixed(2)]),
        ]
  );
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="qr-${purchases ? "sales" : "products"}-${report.range.from}-to-${report.range.to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
