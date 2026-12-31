import "server-only";
import { prisma } from "@/lib/prisma";
import { toPaise } from "@/lib/commerce/money";

/** IST calendar dates → [from 00:00, to 24:00) instants; defaults to the last 30 days. */
export function reportRange(fromParam?: string, toParam?: string) {
  const day = { test: (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) };
  const today = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const to = toParam && day.test(toParam) ? toParam : today;
  const from =
    fromParam && day.test(fromParam)
      ? fromParam
      : new Date(Date.parse(`${to}T00:00:00+05:30`) - 29 * 86_400_000 + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return {
    from,
    to,
    start: new Date(`${from}T00:00:00+05:30`),
    end: new Date(Date.parse(`${to}T00:00:00+05:30`) + 86_400_000),
  };
}

/** The ledger's optional dates (India time): either end can be left open. */
export function ledgerRange(fromParam: unknown, toParam: unknown): { from?: string; to?: string; start?: Date; end?: Date } {
  const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : undefined);
  const [from, to] = [day(fromParam), day(toParam)];
  return {
    from,
    to,
    start: from ? new Date(`${from}T00:00:00+05:30`) : undefined,
    end: to ? new Date(Date.parse(`${to}T00:00:00+05:30`) + 86_400_000) : undefined,
  };
}

/**
 * Every line delivered in a range, with the snapshots money is computed from
 * (plan §8.6): what the customer paid, the supply price or commission frozen
 * when a partner delivered it, the outlet, market pincode and category.
 *
 * ponytail: loads the range into memory; fine for months of a few outlets,
 * move the sums into SQL when a range runs into tens of thousands of lines.
 */
export async function deliveredLines(start: Date, end: Date) {
  const rows = await prisma.orderItem.findMany({
    where: { cancelledAt: null, delivery: { status: "DELIVERED", deliveredAt: { gte: start, lt: end } } },
    select: {
      sku: true,
      name: true,
      kind: true,
      quantity: true,
      price: true,
      total: true,
      supplyPrice: true,
      commission: true,
      delivery: {
        select: {
          id: true,
          fee: true,
          deliveredAt: true,
          outlet: { select: { id: true, name: true, type: true } },
          order: { select: { orderNumber: true, address: { select: { pincode: true } } } },
        },
      },
      variant: {
        select: {
          product: {
            select: {
              categories: { where: { category: { ownerOutletId: null } }, select: { category: { select: { name: true, parent: { select: { name: true } } } } }, take: 1 },
            },
          },
        },
      },
    },
    orderBy: { delivery: { deliveredAt: "asc" } },
  });
  return rows.map((r) => ({
    deliveredAt: r.delivery!.deliveredAt!,
    orderNumber: r.delivery!.order.orderNumber,
    deliveryId: r.delivery!.id,
    deliveryFeePaise: toPaise(Number(r.delivery!.fee)),
    pincode: r.delivery!.order.address?.pincode ?? "",
    outletId: r.delivery!.outlet?.id ?? "",
    outlet: r.delivery!.outlet?.name ?? "",
    outletType: r.delivery!.outlet?.type ?? "",
    // Top-level platform category, the level commission is set at.
    category: r.variant.product.categories[0]?.category.parent?.name ?? r.variant.product.categories[0]?.category.name ?? "",
    sku: r.sku,
    name: r.name,
    kind: r.kind,
    quantity: r.quantity,
    unitPricePaise: toPaise(Number(r.price)),
    paidPaise: toPaise(Number(r.total)),
    supplyPaise: r.supplyPrice === null ? null : toPaise(Number(r.supplyPrice)) * r.quantity,
    commissionPaise: r.commission === null ? null : toPaise(Number(r.commission)),
  }));
}

export type ReportLine = Awaited<ReturnType<typeof deliveredLines>>[number];

/** Per outlet: sales, supply owed, commission earned, delivery fees (each delivery once). */
export function byOutlet(lines: ReportLine[]) {
  const out = new Map<string, { outlet: string; type: string; sales: number; supply: number; commission: number; fees: number }>();
  const feeSeen = new Set<string>();
  for (const l of lines) {
    const row = out.get(l.outletId) ?? { outlet: l.outlet, type: l.outletType, sales: 0, supply: 0, commission: 0, fees: 0 };
    row.sales += l.paidPaise;
    row.supply += l.supplyPaise ?? 0;
    row.commission += l.commissionPaise ?? 0;
    if (!feeSeen.has(l.deliveryId)) {
      feeSeen.add(l.deliveryId);
      row.fees += l.deliveryFeePaise;
    }
    out.set(l.outletId, row);
  }
  return [...out.values()].sort((a, b) => b.sales - a.sales);
}

export type ReportFilters = { outlet?: string; market?: string; category?: string };

/**
 * The delivered lines for a report, narrowed by outlet id, market slug (its
 * pincodes) and platform category name (PRD §18 filters). Unknown values
 * narrow to nothing rather than being ignored.
 */
export async function reportLines(start: Date, end: Date, f: ReportFilters) {
  const [lines, market] = await Promise.all([
    deliveredLines(start, end),
    f.market ? prisma.market.findUnique({ where: { slug: f.market }, select: { pincodes: true } }) : null,
  ]);
  const pins = f.market ? new Set(market?.pincodes ?? []) : null;
  return lines.filter(
    (l) =>
      (!f.outlet || l.outletId === f.outlet) &&
      (!pins || pins.has(l.pincode)) &&
      (!f.category || l.category === f.category)
  );
}
