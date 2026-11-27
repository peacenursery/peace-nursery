export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { X } from "lucide-react";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { idSchema, pageSlice, safeQueryString } from "@/lib/validation";
import { STOCK_MOVE_LABELS } from "@/lib/stock-ledger";
import { EmptyRow, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { AdminPagination, FilterTabs } from "@/components/admin/admin-pagination";
import { SearchInput } from "@/components/admin/search-input";
import { readSort, SortableHead } from "@/components/admin/sortable-head";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "2-digit", hour: "numeric", minute: "2-digit" });
const MODE_LABEL: Record<string, string> = { CASH: "cash", UPI: "UPI", CARD: "card", OTHER: "other" };

/** Tabs: each groups the kinds of movement a person thinks of together. */
const GROUPS = {
  online: { label: "Online orders", kinds: ["ONLINE_ORDER", "ORDER_RELEASED"] },
  counter: { label: "Counter sales", kinds: ["COUNTER_SALE", "COUNTER_SALE_VOID"] },
  counts: { label: "Counts", kinds: ["COUNT", "CSV_IMPORT", "NEW_LINE"] },
  platform: { label: "By Peace Nursery", kinds: ["ADJUST"] },
} as const;
type Group = keyof typeof GROUPS;

/**
 * Where every unit went: each change to the shelf count with what caused it
 * (an online order and its customer, a counter sale and its buyer, a count)
 * and who did it.
 */
export default async function StockHistoryPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const search = (await props.searchParams) ?? {};
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_stock", "update")) notFound();
  const outletId = access.outlet.id;
  const pathname = `/outlet/${slug}/stock/history`;

  const group = (Object.keys(GROUPS) as Group[]).find((g) => g === search.kind) ?? null;
  const item = idSchema.safeParse(search.item).success ? String(search.item) : null;
  const q = safeQueryString(typeof search.search === "string" ? search.search : undefined);
  const sort = readSort(search, ["when", "change"] as const, ["when", "desc"]);
  const at = pageSlice(search.page, 50);

  const base: Prisma.StockMovementWhereInput = {
    outletId,
    ...(item ? { variantId: item } : {}),
    ...(q
      ? {
          OR: [
            { variant: { sku: { contains: q, mode: "insensitive" } } },
            { variant: { name: { contains: q, mode: "insensitive" } } },
            { variant: { product: { name: { contains: q, mode: "insensitive" } } } },
          ],
        }
      : {}),
  };
  const where: Prisma.StockMovementWhereInput = { ...base, ...(group ? { kind: { in: [...GROUPS[group].kinds] } } : {}) };

  const [moves, total, byKind, line] = await Promise.all([
    prisma.stockMovement.findMany({
      where,
      include: {
        variant: { select: { name: true, sku: true, product: { select: { name: true } } } },
        sale: { select: { number: true, customerName: true, customerPhone: true, paymentMode: true } },
      },
      orderBy: [sort.key === "change" ? { change: sort.dir } : { createdAt: sort.dir }, { id: "desc" }],
      skip: at.skip,
      take: at.take,
    }),
    prisma.stockMovement.count({ where }),
    prisma.stockMovement.groupBy({ by: ["kind"], where: base, _sum: { change: true }, _count: true }),
    item
      ? prisma.inventory.findUnique({
          where: { variantId_outletId: { variantId: item, outletId } },
          select: { available: true, reserved: true, variant: { select: { name: true, product: { select: { name: true } } } } },
        })
      : null,
  ]);

  // Orders, their customers and the people who moved stock, in two lookups.
  const [orders, people, deliveries] = await Promise.all([
    prisma.order.findMany({
      where: { id: { in: [...new Set(moves.flatMap((m) => (m.orderId ? [m.orderId] : [])))] } },
      select: { id: true, orderNumber: true, address: { select: { name: true, pincode: true } } },
    }),
    prisma.user.findMany({
      where: { id: { in: [...new Set(moves.flatMap((m) => (m.userId ? [m.userId] : [])))] } },
      select: { id: true, name: true, email: true },
    }),
    prisma.delivery.findMany({
      where: { id: { in: [...new Set(moves.flatMap((m) => (m.deliveryId ? [m.deliveryId] : [])))] }, outletId },
      select: { id: true },
    }),
  ]);
  const orderOf = new Map(orders.map((o) => [o.id, o]));
  const personOf = new Map(people.map((p) => [p.id, p.name ?? p.email ?? "Team member"]));
  const ownDelivery = new Set(deliveries.map((d) => d.id));
  const sumOf = (kinds: readonly string[]) =>
    byKind.filter((k) => kinds.includes(k.kind)).reduce((n, k) => n + (k._sum.change ?? 0), 0);
  const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
  const clearItem = { ...search };
  delete clearItem.item;
  delete clearItem.page;

  return (
    <>
      <PageHeader
        title="Stock history"
        description="Every change to your shelf count: online orders and who they went to, counter sales, counts, and what came back from cancelled orders."
        back={{ href: `/outlet/${slug}/stock`, label: "Stock" }}
      />

      {item && line && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Showing one item:</span>
          <span className="inline-flex items-center gap-1 rounded-full border border-primary bg-pn-green-50 py-1 pr-1 pl-3 font-medium text-primary">
            {line.variant.product.name} — {line.variant.name}
            <Link href={{ pathname, query: clearItem }} aria-label="Show every item" className="grid size-6 place-items-center rounded-full hover:bg-pn-green-100">
              <X className="size-3.5" aria-hidden />
            </Link>
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Online orders" value={signed(sumOf(GROUPS.online.kinds))} hint="Net, after cancellations" />
        <StatTile label="Counter sales" value={signed(sumOf(GROUPS.counter.kinds))} hint="Net, after voids" />
        <StatTile label="Counts and new stock" value={signed(sumOf([...GROUPS.counts.kinds, ...GROUPS.platform.kinds]))} hint="What counts found or added" />
        {item && line ? (
          <StatTile label="On the shelf now" value={line.available} hint={line.reserved ? `${line.reserved} more held for paid orders` : "Free to sell"} />
        ) : (
          <StatTile label="Changes recorded" value={byKind.reduce((n, k) => n + k._count, 0).toLocaleString("en-IN")} />
        )}
      </div>

      <Panel bodyClassName="p-0">
        <div className="space-y-3 border-b px-5 py-4">
          <SearchInput placeholder="Item name or SKU" label="Search stock history" />
          <FilterTabs
            param="kind"
            label="Kind of change"
            options={(Object.keys(GROUPS) as Group[]).map((g) => ({
              value: g,
              label: GROUPS[g].label,
              count: byKind.filter((k) => (GROUPS[g].kinds as readonly string[]).includes(k.kind)).reduce((n, k) => n + k._count, 0),
            }))}
            active={group ?? ""}
            pathname={pathname}
            searchParams={search}
          />
        </div>
        {moves.length === 0 ? (
          <EmptyRow
            message={q || group || item ? "Nothing matches" : "No stock changes recorded yet"}
            hint={q || group || item ? undefined : "From now on every order, counter sale and count shows up here."}
          />
        ) : (
          <div className="overflow-x-auto">
            <Table className="min-w-[56rem]">
              <TableHeader>
                <TableRow className="bg-pn-neutral-50/70 hover:bg-pn-neutral-50/70">
                  <SortableHead label="When" sortKey="when" current={sort} pathname={pathname} searchParams={search} className="pl-5" />
                  <TableHead>Item</TableHead>
                  <SortableHead label="Change" sortKey="change" current={sort} pathname={pathname} searchParams={search} align="right" />
                  <TableHead>What happened</TableHead>
                  <TableHead>Went to / came from</TableHead>
                  <TableHead className="pr-5">By</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {moves.map((m) => {
                  const order = m.orderId ? orderOf.get(m.orderId) : undefined;
                  const itemHref = { pathname, query: { ...clearItem, item: m.variantId } };
                  return (
                    <TableRow key={m.id}>
                      <TableCell className="pl-5 whitespace-nowrap tabular-nums text-muted-foreground">{when.format(m.createdAt)}</TableCell>
                      <TableCell className="max-w-72">
                        <Link href={itemHref} className="block truncate font-medium hover:underline" title="Only this item">
                          {m.variant.product.name} — {m.variant.name}
                        </Link>
                        <span className="font-mono text-xs text-muted-foreground">{m.variant.sku}</span>
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-right font-semibold tabular-nums",
                          m.change < 0 ? "text-pn-danger-ink" : "text-pn-green-700"
                        )}
                      >
                        {signed(m.change)}
                      </TableCell>
                      <TableCell>{STOCK_MOVE_LABELS[m.kind] ?? m.kind}</TableCell>
                      <TableCell className="max-w-80">
                        {order ? (
                          <span>
                            {m.deliveryId && ownDelivery.has(m.deliveryId) ? (
                              <Link href={`/outlet/${slug}/orders/${m.deliveryId}`} className="font-mono text-xs underline-offset-2 hover:underline">
                                {order.orderNumber}
                              </Link>
                            ) : (
                              <span className="font-mono text-xs">{order.orderNumber}</span>
                            )}
                            {order.address && (
                              <span className="text-muted-foreground">
                                {" "}
                                · {order.address.name}, {order.address.pincode}
                              </span>
                            )}
                          </span>
                        ) : m.sale ? (
                          <span>
                            <Link href={`/outlet/${slug}/sales?search=CS-${m.sale.number}`} className="font-mono text-xs underline-offset-2 hover:underline">
                              CS-{m.sale.number}
                            </Link>
                            <span className="text-muted-foreground">
                              {" "}
                              · {m.sale.customerName ?? "Walk-in"}
                              {m.sale.customerPhone ? `, ${m.sale.customerPhone}` : ""} · paid {MODE_LABEL[m.sale.paymentMode] ?? m.sale.paymentMode}
                            </span>
                          </span>
                        ) : (
                          <span className="text-muted-foreground">{m.note ?? "—"}</span>
                        )}
                      </TableCell>
                      <TableCell className="pr-5 text-muted-foreground">{m.userId ? (personOf.get(m.userId) ?? "Former member") : "Automatic"}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
        <AdminPagination page={at.page} totalPages={at.pages(total)} total={total} pathname={pathname} searchParams={search} noun={["change", "changes"]} />
      </Panel>
    </>
  );
}
