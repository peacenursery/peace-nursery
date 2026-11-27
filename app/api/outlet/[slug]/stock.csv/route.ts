import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireOutlet } from "@/lib/outlet-guard";
import { toCsv } from "@/lib/csv";
import { committedStock } from "@/lib/stock-ledger";

/**
 * The outlet's stock as a spreadsheet: one row per line, with the SKU the
 * import matches on. Edit the count (and COD) columns and upload it back on
 * the Stock page.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let outletId: string;
  try {
    outletId = (await requireOutlet(slug, "outlet_stock", "update")).outlet.id;
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }
  const rows = await prisma.inventory.findMany({
    where: { outletId },
    select: {
      variantId: true,
      available: true,
      reserved: true,
      codEnabled: true,
      lowStockThreshold: true,
      confirmedAt: true,
      variant: { select: { sku: true, name: true, product: { select: { name: true } } } },
    },
    orderBy: [{ variant: { product: { name: "asc" } } }, { variant: { sortOrder: "asc" } }],
  });
  // Shelf = free + held, so uploading an unchanged export changes nothing.
  const committed = await committedStock(outletId);
  const held = (r: (typeof rows)[number]) => r.reserved + (committed.get(r.variantId) ?? 0);
  const body = toCsv([
    ["sku", "product", "size", "on_the_shelf", "held_for_orders", "free_to_sell", "low_stock_line", "cod", "last_counted"],
    ...rows.map((r) => [
      r.variant.sku,
      r.variant.product.name,
      r.variant.name,
      String(r.available + held(r)),
      String(held(r)),
      String(r.available),
      String(r.lowStockThreshold),
      r.codEnabled ? "yes" : "no",
      r.confirmedAt?.toISOString().slice(0, 10) ?? "",
    ]),
  ]);
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug}-stock.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
