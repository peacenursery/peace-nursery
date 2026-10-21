import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/auth-guard";
import { reportLines, reportRange } from "@/lib/finance-report";

/**
 * Every line delivered in a date range as CSV (plan §8.6), for the
 * accountant: the snapshots each payout was computed from.
 */
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || !(await hasPermission(session.user.id, "finance", "read"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }
  const params = request.nextUrl.searchParams;
  const range = reportRange(params.get("from") ?? undefined, params.get("to") ?? undefined);
  const lines = await reportLines(range.start, range.end, {
    outlet: params.get("outlet") ?? undefined,
    market: params.get("market") ?? undefined,
    category: params.get("category") ?? undefined,
  });

  const money = (paise: number | null) => (paise === null ? "" : (paise / 100).toFixed(2));
  const rows = [
    [
      "delivered_at", "order", "delivery", "outlet", "outlet_type", "pincode", "category", "sku", "item",
      "kind", "quantity", "unit_price", "paid", "supply_total", "commission", "delivery_fee",
    ],
    ...lines.map((l) => [
      l.deliveredAt.toISOString(), l.orderNumber, l.deliveryId, l.outlet, l.outletType, l.pincode, l.category,
      l.sku, l.name, l.kind, String(l.quantity), money(l.unitPricePaise), money(l.paidPaise),
      money(l.supplyPaise), money(l.commissionPaise), money(l.deliveryFeePaise),
    ]),
  ];
  const body = rows.map((r) => r.map(cell).join(",")).join("\r\n");
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="peace-nursery-lines-${range.from}-to-${range.to}.csv"`,
    },
  });
}

/** Quoted when needed; a leading = + - @ is defused so a spreadsheet never runs a name as a formula. */
function cell(value: string) {
  const numeric = /^-?\d+(\.\d+)?$/.test(value);
  const safe = !numeric && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
