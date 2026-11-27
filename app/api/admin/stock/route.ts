import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { toCsv } from "@/lib/csv";
import { idSchema } from "@/lib/validation";

/** Every stock line (or one outlet's, ?outlet=) as CSV, for planning restocks in a spreadsheet. */
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id || !(await hasPermission(session.user.id, "inventory", "read"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }
  const outlet = idSchema.safeParse(request.nextUrl.searchParams.get("outlet"));
  const rows = await prisma.inventory.findMany({
    where: outlet.success ? { outletId: outlet.data } : {},
    select: {
      available: true,
      reserved: true,
      lowStockThreshold: true,
      listingStatus: true,
      confirmedAt: true,
      outlet: { select: { name: true } },
      variant: { select: { sku: true, name: true, product: { select: { name: true } } } },
    },
    orderBy: [{ outlet: { name: "asc" } }, { variant: { product: { name: "asc" } } }],
  });
  const body = toCsv([
    ["outlet", "sku", "product", "size", "available", "held_for_orders", "low_stock_line", "listing", "last_counted"],
    ...rows.map((r) => [
      r.outlet.name,
      r.variant.sku,
      r.variant.product.name,
      r.variant.name,
      String(r.available),
      String(r.reserved),
      String(r.lowStockThreshold),
      r.listingStatus,
      r.confirmedAt?.toISOString().slice(0, 10) ?? "",
    ]),
  ]);
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="peace-nursery-stock.csv"',
      "Cache-Control": "no-store",
    },
  });
}
