export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import Link from "next/link";
import { Banknote, CheckCircle2, Clock3, QrCode, Store } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { daysAgo } from "@/lib/outlet-products";
import { pageSlice } from "@/lib/validation";
import { EmptyRow, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { AdminPagination, FilterTabs } from "@/components/admin/admin-pagination";
import { DailyBars, perDay } from "@/components/shared/charts";
import { sheet } from "@/components/rider/delivery-bits";
import { paise, rupees, shortDate } from "@/lib/rider-run";

export const metadata: Metadata = { title: "Cash" };

const VIEWS: Record<string, { label: string; where: object }> = {
  "": { label: "All", where: {} },
  held: { label: "Not handed in", where: { mode: "CASH", depositedAt: null } },
  cash: { label: "Cash", where: { mode: "CASH" } },
  upi: { label: "UPI", where: { mode: "UPI" } },
};

/**
 * Money collected at the door: what's still in hand (per nursery, to hand in
 * there), every collection with whether it's been handed in, and how the
 * last two weeks went.
 */
export default async function RiderCashPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await auth();
  const riderId = session!.user!.id!;
  const search = (await props.searchParams) ?? {};
  const viewKey = typeof search.view === "string" && search.view in VIEWS ? search.view : "";
  const at = pageSlice(search.page, 15);
  const where = { riderId, ...VIEWS[viewKey].where };

  const [held, rows, total, fortnight, done] = await Promise.all([
    prisma.cashCollection.findMany({
      where: { riderId, mode: "CASH", depositedAt: null },
      select: { amount: true, outlet: { select: { name: true } } },
    }),
    prisma.cashCollection.findMany({
      where,
      select: {
        id: true,
        amount: true,
        mode: true,
        createdAt: true,
        depositedAt: true,
        outlet: { select: { name: true } },
        delivery: { select: { id: true, order: { select: { orderNumber: true } } } },
      },
      orderBy: { createdAt: "desc" },
      skip: at.skip,
      take: at.take,
    }),
    prisma.cashCollection.count({ where }),
    prisma.cashCollection.findMany({ where: { riderId, createdAt: { gt: daysAgo(14) } }, select: { amount: true } }),
    prisma.delivery.findMany({ where: { riderId, status: "DELIVERED", deliveredAt: { gt: daysAgo(14) } }, select: { deliveredAt: true } }),
  ]);

  const inHand = new Map<string, number>();
  for (const c of held) inHand.set(c.outlet.name, (inHand.get(c.outlet.name) ?? 0) + paise(c.amount));
  const heldTotal = [...inHand.values()].reduce((a, b) => a + b, 0);
  const collected14 = fortnight.reduce((s, c) => s + paise(c.amount), 0);

  return (
    <div className="space-y-5">
      <PageHeader title="Cash" description="Money collected at the door. Hand cash in at the nursery; they confirm it here." />

      <section aria-label="Summary" className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatTile
          label="Cash in hand"
          value={rupees(heldTotal)}
          icon={<Banknote aria-hidden />}
          tone={heldTotal > 0 ? "warning" : "default"}
          hint={heldTotal > 0 ? "Hand this in at the nursery" : "Nothing to hand in"}
        />
        <StatTile label="Collected, 14 days" value={rupees(collected14)} icon={<QrCode aria-hidden />} hint={`${fortnight.length} collections`} />
        <StatTile label="Delivered, 14 days" value={done.length} icon={<CheckCircle2 aria-hidden />} href="/rider/deliveries?view=done" />
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section className={cn(sheet, "self-start")} aria-label="Collections">
          <div className="space-y-3 border-b border-pn-neutral-200 p-4">
            <h2 className="text-base font-semibold">Collections</h2>
            <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] [&_a]:shrink-0 [&_nav]:flex-nowrap">
              <FilterTabs param="view" label="Collection type" active={viewKey} pathname="/rider/cash" searchParams={search} options={Object.entries(VIEWS).filter(([k]) => k).map(([value, v]) => ({ value, label: v.label }))} />
            </div>
          </div>
          {rows.length === 0 ? (
            <EmptyRow message="No collections here yet." />
          ) : (
            <ul className="divide-y divide-pn-neutral-200 text-sm">
              {rows.map((c) => (
                <li key={c.id}>
                  <Link href={`/rider/deliveries/${c.delivery.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-pn-sage-50">
                    <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", c.mode === "UPI" ? "bg-pn-sage-100 text-pn-green-700" : "bg-pn-warning-tint text-pn-warning-ink")}>
                      {c.mode === "UPI" ? <QrCode className="size-4" aria-hidden /> : <Banknote className="size-4" aria-hidden />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{c.delivery.order.orderNumber}</span>
                      <span className="block truncate text-xs text-pn-neutral-650">
                        {shortDate(c.createdAt)} · {c.outlet.name}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-semibold tabular-nums">{rupees(paise(c.amount))}</span>
                      <span className="inline-flex items-center gap-1 text-xs text-pn-neutral-650">
                        {c.mode === "UPI" ? (
                          "UPI, paid in"
                        ) : c.depositedAt ? (
                          <>
                            <CheckCircle2 className="size-3 text-pn-green-700" aria-hidden />
                            Handed in
                          </>
                        ) : (
                          <>
                            <Clock3 className="size-3 text-pn-warning-ink" aria-hidden />
                            In hand
                          </>
                        )}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <AdminPagination page={at.page} totalPages={at.pages(total)} total={total} pathname="/rider/cash" searchParams={search} noun={["collection", "collections"]} />
        </section>

        <div className="space-y-5">
          <Panel title="Hand in at" description={inHand.size ? "Cash still with you, by nursery." : "All cash handed in."}>
            {inHand.size === 0 ? (
              <p className="flex items-center gap-2 text-sm text-pn-neutral-650">
                <CheckCircle2 className="size-4 text-pn-green-700" aria-hidden />
                Nothing in hand.
              </p>
            ) : (
              <ul className="space-y-2 text-sm">
                {[...inHand].map(([outlet, p]) => (
                  <li key={outlet} className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2">
                      <Store className="size-4 text-pn-neutral-650" aria-hidden />
                      {outlet}
                    </span>
                    <span className="font-semibold tabular-nums">{rupees(p)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {done.length > 0 && (
            <Panel title="Your deliveries, last 14 days">
              <DailyBars label="Deliveries" points={perDay(done.map((d) => ({ at: d.deliveredAt })), 14)} />
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
