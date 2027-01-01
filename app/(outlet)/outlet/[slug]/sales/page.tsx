export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { History } from "lucide-react";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { istMidnight } from "@/lib/ops-metrics";
import { daysAgo } from "@/lib/outlet-products";
import { pageSlice, safeQueryString } from "@/lib/validation";
import { EmptyRow, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { AdminPagination, FilterTabs } from "@/components/admin/admin-pagination";
import { SearchInput } from "@/components/admin/search-input";
import { readSort, SortableHead } from "@/components/admin/sortable-head";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { CART_CODE, cartForCashier, shopPriceOf } from "@/lib/in-shop";
import { Button } from "@/components/ui/button";
import { CounterSaleForm, VoidSaleButton } from "@/components/outlet/counter-sale-form";

const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const MODE_LABEL: Record<string, string> = { CASH: "Cash", UPI: "UPI", CARD: "Card", OTHER: "Other" };

/**
 * Sales made in the shop, off the platform. Recording one takes the items off
 * the shelf count, so online customers are never sold what already left.
 */
export default async function CounterSalesPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const search = (await props.searchParams) ?? {};
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_stock", "update")) notFound();
  const outletId = access.outlet.id;
  const pathname = `/outlet/${slug}/sales`;

  const view = search.view === "voided" ? "voided" : "";
  const q = safeQueryString(typeof search.search === "string" ? search.search : undefined);
  const sort = readSort(search, ["when", "total"] as const, ["when", "desc"]);
  const at = pageSlice(search.page, 50);
  const csNumber = q?.match(/^cs-?(\d{1,9})$/i)?.[1];
  const where: Prisma.CounterSaleWhereInput = {
    outletId,
    voidedAt: view === "voided" ? { not: null } : null,
    ...(csNumber
      ? { number: Number(csNumber) }
      : q
        ? {
            OR: [
              { customerName: { contains: q, mode: "insensitive" } },
              { customerPhone: { contains: q } },
              { items: { some: { name: { contains: q, mode: "insensitive" } } } },
            ],
          }
        : {}),
  };
  const live = { outletId, voidedAt: null };
  const sum = (from: Date) =>
    prisma.counterSale.aggregate({ where: { ...live, createdAt: { gte: from } }, _sum: { total: true }, _count: true });

  const [stock, sales, total, today, week, month, nVoided] = await Promise.all([
    prisma.inventory.findMany({
      where: { outletId },
      select: { variantId: true, available: true, shopPrice: true, variant: { select: { name: true, sku: true, price: true, shopPrice: true, product: { select: { name: true, media: { where: { isPrimary: true }, take: 1, select: { url: true } }, categories: { where: { isPrimary: true }, take: 1, select: { category: { select: { name: true, parent: { select: { name: true } } } } } } } } } } },
      orderBy: [{ variant: { product: { name: "asc" } } }, { variant: { sortOrder: "asc" } }],
    }),
    prisma.counterSale.findMany({
      where,
      include: { items: { select: { name: true, quantity: true } } },
      orderBy: [sort.key === "total" ? { total: sort.dir } : { createdAt: sort.dir }, { id: "desc" }],
      skip: at.skip,
      take: at.take,
    }),
    prisma.counterSale.count({ where }),
    sum(istMidnight()),
    sum(daysAgo(7)),
    sum(daysAgo(30)),
    prisma.counterSale.count({ where: { outletId, voidedAt: { not: null } } }),
  ]);
  const people = await prisma.user.findMany({
    where: { id: { in: [...new Set(sales.map((s) => s.recordedBy))] } },
    select: { id: true, name: true, email: true },
  });
  const who = (id: string) => people.find((p) => p.id === id)?.name ?? people.find((p) => p.id === id)?.email ?? "—";
  const items = stock.map((s) => ({
    variantId: s.variantId,
    label: `${s.variant.product.name} — ${s.variant.name}`,
    sku: s.variant.sku,
    available: s.available,
    price: shopPriceOf(s),
    image: s.variant.product.media[0]?.url ?? null,
    group: s.variant.product.categories[0]?.category.parent?.name ?? s.variant.product.categories[0]?.category.name ?? "Other",
  }));
  const canRecord = !access.viewer;
  const typed = canRecord && typeof search.cart === "string" ? search.cart.trim().toUpperCase().slice(0, 12) : "";
  const found = typed ? (CART_CODE.test(typed) ? await cartForCashier(outletId, typed) : { error: "A cart code is 6 letters and numbers." }) : null;
  const cart = found && "cart" in found ? found.cart : undefined;
  const tile = (a: typeof today) => `${rupees(Number(a._sum.total ?? 0))}`;
  const hint = (a: typeof today) => `${a._count} sale${a._count === 1 ? "" : "s"}`;

  return (
    <>
      <PageHeader
        title="Counter"
        description="Open the customer's cart by its code, or tap what they're buying. Stock goes down by itself."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href={`/outlet/${slug}/stock/history`}>
              <History data-icon="inline-start" />
              Stock history
            </Link>
          </Button>
        }
      />
      {canRecord && (
        <CounterShell
          title={cart ? `Cart ${cart.code}` : "What are they buying?"}
          description={cart ? "From the customer's phone. Check it, then take the payment." : undefined}
          actions={
            cart ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={pathname}>Close this cart</Link>
              </Button>
            ) : (
              <form action={pathname} className="flex items-center gap-2">
                <Input name="cart" aria-label="Customer's cart code" placeholder="Cart code" defaultValue={typed} maxLength={6} autoComplete="off" autoCapitalize="characters" className="h-11 w-32 font-mono uppercase md:h-9" />
                <Button type="submit" variant="outline" className="h-11 md:h-9">
                  Open cart
                </Button>
              </form>
            )
          }
        >
          {found && "error" in found && (
            <p role="alert" className="rounded-2xl bg-pn-gold-100 px-4 py-3 text-sm font-medium text-pn-warning-ink">
              {found.error}
            </p>
          )}
          {items.length === 0 ? (
            <EmptyRow message="Nothing in stock here yet" hint="Add products or platform listings first; their stock is what you sell from." />
          ) : (
            <CounterSaleForm key={cart?.code ?? "new"} slug={slug} items={items} cart={cart && { code: cart.code, lines: cart.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity, price: l.price })) }} />
          )}
        </CounterShell>
      )}

      {/* After the till: the cashier has someone waiting. */}
      <div className="grid grid-cols-3 gap-3">
        <StatTile label="Today" value={tile(today)} hint={hint(today)} />
        <StatTile label="Last 7 days" value={tile(week)} hint={hint(week)} />
        <StatTile label="Last 30 days" value={tile(month)} hint={hint(month)} />
      </div>

      <Panel bodyClassName="p-0">
        <div className="space-y-3 border-b px-5 py-4">
          <SearchInput placeholder="CS number, customer or item" label="Search counter sales" />
          <FilterTabs
            param="view"
            label="Sales views"
            allLabel="Sales"
            options={[{ value: "voided", label: "Voided", count: nVoided }]}
            active={view}
            pathname={pathname}
            searchParams={search}
          />
        </div>
        {sales.length === 0 ? (
          <EmptyRow
            message={q ? "No sale matches that" : view ? "Nothing voided" : "No counter sales yet"}
            hint={q || view ? undefined : "Sales you record above show up here, newest first."}
          />
        ) : (
          <div className="overflow-x-auto">
            <Table className="min-w-[52rem]">
              <TableHeader>
                <TableRow className="bg-pn-cream/70 hover:bg-pn-cream/70">
                  <TableHead className="pl-5">Sale</TableHead>
                  <SortableHead label="When" sortKey="when" current={sort} pathname={pathname} searchParams={search} />
                  <TableHead>Items</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Paid by</TableHead>
                  <SortableHead label="Total" sortKey="total" current={sort} pathname={pathname} searchParams={search} align="right" />
                  <TableHead>Recorded by</TableHead>
                  <TableHead className="pr-5" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {sales.map((s) => {
                  const units = s.items.reduce((n, i) => n + i.quantity, 0);
                  return (
                    <TableRow key={s.id} className={s.voidedAt ? "text-muted-foreground" : undefined}>
                      <TableCell className="pl-5 font-mono text-xs">CS-{s.number}</TableCell>
                      <TableCell className="tabular-nums">{when.format(s.createdAt)}</TableCell>
                      <TableCell className="max-w-72">
                        <p className={s.voidedAt ? "truncate line-through" : "truncate"} title={s.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}>
                          {s.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {units} unit{units === 1 ? "" : "s"}
                          {s.voidedAt ? ` · voided: ${s.voidReason}` : s.note ? ` · ${s.note}` : ""}
                        </p>
                      </TableCell>
                      <TableCell>
                        {s.customerName || s.customerPhone ? (
                          <>
                            <p>{s.customerName ?? "—"}</p>
                            {s.customerPhone && <p className="text-xs text-muted-foreground">{s.customerPhone}</p>}
                          </>
                        ) : (
                          <span className="text-muted-foreground">Walk-in</span>
                        )}
                      </TableCell>
                      <TableCell>{MODE_LABEL[s.paymentMode] ?? s.paymentMode}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{rupees(Number(s.total))}</TableCell>
                      <TableCell className="text-muted-foreground">{who(s.recordedBy)}</TableCell>
                      <TableCell className="pr-5 text-right">
                        {canRecord && !s.voidedAt && <VoidSaleButton slug={slug} saleId={s.id} number={s.number} />}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
        <AdminPagination page={at.page} totalPages={at.pages(total)} total={total} pathname={pathname} searchParams={search} noun={["sale", "sales"]} />
      </Panel>
    </>
  );
}

/** The till isn't a card: its tiles and its bill are. */
function CounterShell({ title, description, actions, children }: { title: string; description?: string; actions: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[1.0625rem] font-bold">{title}</h2>
          {description && <p className="text-sm text-pn-neutral-650">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}
