export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { ledgerSummary } from "@/lib/settlement";
import { LEDGER_KIND_LABELS } from "@/lib/constants";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

/**
 * What the outlet has earned and been paid (plan §8.3, §9.3). Peace Nursery
 * never holds a balance for it to withdraw: each delivered order's share is
 * sent through Razorpay, held until the return window closes, then settled
 * to the bank.
 */
export default async function OutletEarningsPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_earnings", "read")) notFound();
  const outletId = access.outlet.id;

  const outlet = await prisma.outlet.findUniqueOrThrow({
    where: { id: outletId },
    select: { type: true, razorpayAccountId: true },
  });
  if (outlet.type !== "PARTNER") {
    return (
      <>
        <PageHeader title="Earnings" />
        <Panel>
          <p className="text-sm text-muted-foreground">
            This is a Peace Nursery outlet: its sales are Peace Nursery&apos;s, so there are no payouts here.
          </p>
        </Panel>
      </>
    );
  }

  const [summary, entries] = await Promise.all([
    ledgerSummary(outletId),
    prisma.outletLedgerEntry.findMany({
      where: { outletId },
      include: { delivery: { select: { order: { select: { orderNumber: true } } } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);

  const cards = [
    { label: "On hold", value: rupees(summary.onHold), note: "Sent, released after the return window" },
    { label: "Paid to your bank", value: rupees(summary.released), note: "Released in the last 30 days" },
    summary.balance < 0
      ? { label: "You owe", value: rupees(-summary.balance), note: "Cash your riders collected; comes off your next payout" }
      : { label: "Not sent yet", value: rupees(summary.balance), note: "Goes out with your next delivered order" },
  ];

  return (
    <>
      <PageHeader
        title="Earnings"
        description="Each delivered order earns its items (after commission and fees) plus its delivery fee. Plants are held 48 hours after delivery, everything else 7 days."
      />
      {!outlet.razorpayAccountId && (
        <Panel>
          <p className="text-sm text-pn-warning">
            Payouts start once Peace Nursery has set up your Razorpay account. Until then, earnings wait here.
          </p>
        </Panel>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        {cards.map((c) => (
          <Panel key={c.label} bodyClassName="p-4">
            <p className="text-xs text-muted-foreground">{c.label}</p>
            <p className="mt-1 text-xl font-semibold">{c.value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{c.note}</p>
          </Panel>
        ))}
      </div>
      <Panel title="Statement" bodyClassName="p-0">
        {entries.length === 0 ? (
          <EmptyRow message="Nothing yet. Your first delivered order shows up here." />
        ) : (
          <ul className="divide-y text-sm">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-3 px-4 py-2">
                <span>
                  {date.format(e.createdAt)} · {LEDGER_KIND_LABELS[e.kind] ?? e.kind}
                  {e.delivery && <span className="text-muted-foreground"> · {e.delivery.order.orderNumber}</span>}
                  {e.note && <span className="text-muted-foreground"> · {e.note}</span>}
                  {e.kind === "TRANSFER" && e.releaseAt && (
                    <span className="text-muted-foreground"> · released {date.format(e.releaseAt)}</span>
                  )}
                </span>
                <span className={e.amount < 0 ? "text-muted-foreground" : "font-medium"}>
                  {e.amount < 0 ? "−" : "+"}
                  {rupees(Math.abs(e.amount))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
