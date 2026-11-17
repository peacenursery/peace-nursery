export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { walletSummary } from "@/lib/settlement";
import {
  LEDGER_KIND_EXPLAINED,
  LEDGER_KIND_LABELS,
  MIN_WITHDRAWAL_RUPEES,
  WITHDRAWAL_METHODS,
} from "@/lib/constants";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/admin/status-pill";
import { CancelWithdrawalButton, WithdrawForm } from "@/components/outlet/withdraw-form";

const rupees = (paise: number) => `₹${(Math.abs(paise) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const signed = (paise: number) => `${paise < 0 ? "−" : "+"}${rupees(paise)}`;
const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

/** Statement order within one delivery: what came in, then what came off. */
const LINE_ORDER = [
  "SALE", "SUPPLY", "DELIVERY_FEE", "SHOP_COUPON", "PLATFORM_DISCOUNT", "COMMISSION", "COMMISSION_GST",
  "TCS", "TDS", "GATEWAY_FEE", "COD_CASH", "RECOVERY", "EARNING", "TRANSFER", "REVERSAL",
];

/**
 * The outlet's wallet: what Peace Nursery owes it, what it can withdraw now,
 * and a statement where every delivered order is broken into its lines —
 * sale, commission, taxes, fees, coupons, cash kept — each explained.
 * Online payments come to Peace Nursery; the outlet asks for its share and
 * Peace Nursery pays it offline (lib/settlement.ts).
 */
export default async function OutletEarningsPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_earnings", "read")) notFound();
  const outletId = access.outlet.id;
  const canWithdraw = outletCan(access, "outlet_earnings", "withdraw");

  const outlet = await prisma.outlet.findUniqueOrThrow({ where: { id: outletId }, select: { type: true, payoutDetails: true } });
  if (outlet.type !== "PARTNER") {
    return (
      <>
        <PageHeader title="Earnings" />
        <Panel>
          <p className="text-sm text-muted-foreground">
            This is a Peace Nursery outlet: its sales are Peace Nursery&apos;s, so there is no wallet here.
          </p>
        </Panel>
      </>
    );
  }

  const [wallet, entries, requests] = await Promise.all([
    walletSummary(outletId),
    prisma.outletLedgerEntry.findMany({
      where: { outletId },
      include: { delivery: { select: { order: { select: { orderNumber: true } } } } },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    prisma.withdrawalRequest.findMany({ where: { outletId }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  const open = requests.find((r) => r.status === "REQUESTED");

  // One group per delivered order, newest first; withdrawals and
  // adjustments stand alone.
  type Entry = (typeof entries)[number];
  const groups: Array<{ key: string; orderNumber: string | null; entries: Entry[] }> = [];
  const byDelivery = new Map<string, (typeof groups)[number]>();
  for (const e of entries) {
    if (e.deliveryId && e.kind !== "WITHDRAWAL" && e.kind !== "ADJUSTMENT") {
      let g = byDelivery.get(e.deliveryId);
      if (!g) {
        g = { key: e.deliveryId, orderNumber: e.delivery?.order.orderNumber ?? null, entries: [] };
        byDelivery.set(e.deliveryId, g);
        groups.push(g);
      }
      g.entries.push(e);
    } else {
      groups.push({ key: e.id, orderNumber: null, entries: [e] });
    }
  }
  const now = new Date();

  const cards = [
    { label: "Available to withdraw", value: rupees(wallet.withdrawable), note: "Earnings past the return window, less any open request", strong: true },
    { label: "In return window", value: (wallet.pending < 0 ? "−" : "") + rupees(wallet.pending), note: "Plants 48 hours after delivery, anything else 7 days" },
    { label: "Requested", value: wallet.requested ? rupees(wallet.requested) : "—", note: open ? `Asked on ${date.format(open.createdAt)}` : "No request waiting" },
    wallet.balance < 0
      ? { label: "You owe", value: rupees(wallet.balance), note: "Cash your riders kept, more than your earnings" }
      : { label: "Total balance", value: rupees(wallet.balance), note: "Everything Peace Nursery owes you" },
  ];

  return (
    <>
      <PageHeader
        title="Earnings"
        description="Every online payment goes to Peace Nursery. Each delivered order adds your share to this wallet after commission, taxes and fees; cash your rider keeps comes off. Ask to withdraw once the return window closes, and Peace Nursery pays you by bank transfer, UPI or cash."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <Panel key={c.label} bodyClassName="p-4">
            <p className="text-xs text-muted-foreground">{c.label}</p>
            <p className={`mt-1 text-xl ${c.strong ? "font-semibold text-pn-green-700" : "font-semibold"}`}>{c.value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{c.note}</p>
          </Panel>
        ))}
      </div>

      <Panel title="Withdraw" bodyClassName="p-4">
        {open ? (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <div>
              <p>
                You asked for <span className="font-semibold">{rupees(open.amount)}</span> on {date.format(open.createdAt)}.
                Peace Nursery will pay it and it will show here.
              </p>
              <p className="mt-1 whitespace-pre-wrap text-muted-foreground">To: {open.payoutDetails}</p>
            </div>
            {canWithdraw && <CancelWithdrawalButton slug={slug} requestId={open.id} />}
          </div>
        ) : !canWithdraw ? (
          <p className="text-sm text-muted-foreground">Only the owner or a manager can ask for a withdrawal.</p>
        ) : wallet.withdrawable < MIN_WITHDRAWAL_RUPEES * 100 ? (
          <p className="text-sm text-muted-foreground">
            You can withdraw once at least ₹{MIN_WITHDRAWAL_RUPEES} is available. Earnings become available when each
            order&apos;s return window closes.
          </p>
        ) : (
          <WithdrawForm
            slug={slug}
            withdrawableRupees={Math.floor(wallet.withdrawable / 100)}
            minRupees={MIN_WITHDRAWAL_RUPEES}
            savedDetails={outlet.payoutDetails}
          />
        )}
      </Panel>

      {requests.length > 0 && (
        <Panel title="Your withdrawal requests" bodyClassName="p-0">
          <ul className="divide-y text-sm">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2">
                <span>
                  {date.format(r.createdAt)} · {rupees(r.amount)}
                  {r.status === "PAID" && (
                    <span className="text-muted-foreground">
                      {" "}
                      · paid {r.decidedAt ? date.format(r.decidedAt) : ""} by{" "}
                      {(WITHDRAWAL_METHODS[r.method as keyof typeof WITHDRAWAL_METHODS] ?? r.method ?? "").toLowerCase()} · ref{" "}
                      {r.reference}
                    </span>
                  )}
                  {r.status === "REJECTED" && <span className="text-muted-foreground"> · {r.adminNote}</span>}
                </span>
                <StatusPill
                  status={r.status}
                  label={{ REQUESTED: "Waiting", PAID: "Paid", REJECTED: "Rejected", CANCELLED: "Cancelled" }[r.status]}
                />
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel
        title="Statement"
        description="Each delivered order, line by line. Open one to see where every rupee went."
        bodyClassName="p-0"
      >
        {groups.length === 0 ? (
          <EmptyRow message="Nothing yet. Your first delivered order shows up here." />
        ) : (
          <ul className="divide-y text-sm">
            {groups.map((g) => {
              const net = g.entries.reduce((s, e) => s + e.amount, 0);
              const first = g.entries[g.entries.length - 1];
              if (!g.orderNumber) {
                return (
                  <li key={g.key} className="flex flex-wrap justify-between gap-3 px-4 py-3">
                    <span>
                      {date.format(first.createdAt)} · <span className="font-medium">{LEDGER_KIND_LABELS[first.kind] ?? first.kind}</span>
                      {first.note && <span className="text-muted-foreground"> · {first.note}</span>}
                      <span className="block text-xs text-muted-foreground">{LEDGER_KIND_EXPLAINED[first.kind]}</span>
                    </span>
                    <span className={net < 0 ? "text-muted-foreground" : "font-medium"}>{signed(net)}</span>
                  </li>
                );
              }
              const release = first.releaseAt;
              const lines = [...g.entries].sort((a, b) => LINE_ORDER.indexOf(a.kind) - LINE_ORDER.indexOf(b.kind));
              return (
                <li key={g.key}>
                  <details className="group">
                    <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-muted/40">
                      <span className="flex items-center gap-2">
                        <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                        <span>
                          <span className="font-medium">Order {g.orderNumber}</span>
                          <span className="text-muted-foreground"> · {date.format(first.createdAt)}</span>
                          {release && (
                            <span className="block text-xs text-muted-foreground">
                              {release > now ? `Withdrawable from ${date.format(release)}` : "Withdrawable"}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className={net < 0 ? "text-muted-foreground" : "font-semibold"}>{signed(net)}</span>
                    </summary>
                    <ul className="space-y-2 bg-muted/30 px-4 py-3 pl-10">
                      {lines.map((e) => (
                        <li key={e.id} className="flex justify-between gap-4">
                          <span>
                            {LEDGER_KIND_LABELS[e.kind] ?? e.kind}
                            {e.note && <span className="text-muted-foreground"> · {e.note}</span>}
                            <span className="block text-xs text-muted-foreground">{LEDGER_KIND_EXPLAINED[e.kind]}</span>
                          </span>
                          <span className={`shrink-0 tabular-nums ${e.amount < 0 ? "text-muted-foreground" : ""}`}>
                            {e.kind === "PLATFORM_DISCOUNT" ? "₹0" : signed(e.amount)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}
