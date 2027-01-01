export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import Link from "next/link";
import { Banknote, CheckCircle2, Clock3, QrCode, Store } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { daysAgo } from "@/lib/outlet-products";
import { pageSlice } from "@/lib/validation";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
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
 * Money collected at the door: what's still with them (per shop, to hand in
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
        delivery: { select: { id: true, order: { select: { orderNumber: true, address: { select: { name: true } } } } } },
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
      <PageHeader title="Cash with you" description="Give it to the shop when you're back. They count it and it clears here." />

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[24rem_minmax(0,1fr)]">
        <div className="space-y-5">
          <section aria-label="Cash with you" className="rounded-3xl bg-pn-marigold p-5 sm:p-6">
            <p className="text-6xl leading-none font-extrabold tracking-[-0.03em] tabular-nums">{rupees(heldTotal)}</p>
            <p className="mt-3 font-semibold">{held.length === 0 ? "Nothing to hand in" : `from ${held.length} ${held.length === 1 ? "delivery" : "deliveries"}`}</p>
            {inHand.size > 0 && (
              <ul className="mt-5 space-y-2 rounded-2xl bg-pn-gold-100 p-4 text-[0.9375rem]">
                {[...inHand].map(([outlet, p]) => (
                  <li key={outlet} className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2">
                      <Store className="size-4 shrink-0" aria-hidden />
                      <span className="truncate">Give to {outlet}</span>
                    </span>
                    <span className="font-bold tabular-nums">{rupees(p)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {done.length > 0 && (
            <Panel title="Your deliveries, last 14 days" description={`${done.length} delivered, ${rupees(collected14)} collected at the door.`} className="max-lg:hidden">
              <DailyBars label="Deliveries" points={perDay(done.map((d) => ({ at: d.deliveredAt })), 14)} />
            </Panel>
          )}
        </div>
        <section className={cn(sheet, "self-start")} aria-label="Collections">
          <div className="space-y-3 border-b border-pn-neutral-200 p-4 sm:px-5">
            <h2 className="text-[1.0625rem] font-bold">Money from the door</h2>
            <div className="overflow-x-auto [scrollbar-width:none] [&_a]:shrink-0 [&_nav]:flex-nowrap">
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
                      <span className="block truncate font-bold">{c.delivery.order.address?.name ?? c.delivery.order.orderNumber}</span>
                      <span className="block truncate text-xs text-pn-neutral-650">
                        {c.delivery.order.orderNumber} · {shortDate(c.createdAt)}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-bold tabular-nums">{rupees(paise(c.amount))}</span>
                      <span className="inline-flex items-center gap-1 text-xs text-pn-neutral-650">
                        {c.mode === "UPI" ? (
                          "UPI, went to the shop"
                        ) : c.depositedAt ? (
                          <>
                            <CheckCircle2 className="size-3 text-pn-green-700" aria-hidden />
                            Handed in
                          </>
                        ) : (
                          <>
                            <Clock3 className="size-3 text-pn-warning-ink" aria-hidden />
                            With you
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
      </div>
    </div>
  );
}
