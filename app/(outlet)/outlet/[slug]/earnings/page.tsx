export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { ledgerPage, walletSummary } from "@/lib/settlement";
import { pageSlice } from "@/lib/validation";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { daysAgo } from "@/lib/outlet-products";
import {
  LEDGER_KIND_EXPLAINED,
  LEDGER_KIND_LABELS,
  LEDGER_LINE_ORDER,
  MIN_WITHDRAWAL_RUPEES,
  WITHDRAWAL_METHODS,
} from "@/lib/constants";
import { EmptyRow, Notice, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { CancelWithdrawalButton, WithdrawForm } from "@/components/outlet/withdraw-form";
import { DailyBars, perDay } from "@/components/shared/charts";

const rupees = (paise: number) => `₹${(Math.abs(paise) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const signed = (paise: number) => `${paise < 0 ? "−" : "+"}${rupees(paise)}`;
const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

/** What an order earned you: the statement lines, less cash kept and payouts. */
const EARNED_KINDS = [
  "SALE", "SUPPLY", "DELIVERY_FEE", "SHOP_COUPON", "COMMISSION", "COMMISSION_GST", "TCS", "TDS", "GATEWAY_FEE", "RECOVERY", "EARNING",
];

/**
 * The outlet's wallet: what Peace Nursery owes it, what it can withdraw now,
 * and a statement where every delivered order is broken into its lines —
 * sale, commission, taxes, fees, coupons, cash kept — each explained.
 * Online payments come to Peace Nursery; the outlet asks for its share and
 * Peace Nursery pays it offline (lib/settlement.ts).
 */
export default async function OutletEarningsPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const search = (await props.searchParams) ?? {};
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_earnings", "read")) notFound();
  const outletId = access.outlet.id;
  const canWithdraw = outletCan(access, "outlet_earnings", "withdraw");

  const outlet = await prisma.outlet.findUniqueOrThrow({ where: { id: outletId }, select: { type: true, payoutDetails: true } });
  if (outlet.type !== "PARTNER") {
    return (
      <>
        <PageHeader title="Earnings" />
        <Notice>This is a Peace Nursery outlet: its sales are Peace Nursery&apos;s, so there is no wallet here.</Notice>
      </>
    );
  }

  const statementAt = pageSlice(search.page, 25);
  const requestsAt = pageSlice(search.requestsPage, 10);
  const [wallet, statement, requests, requestCount, open, earned] = await Promise.all([
    walletSummary(outletId),
    ledgerPage({ outletId, skip: statementAt.skip, take: statementAt.take }),
    prisma.withdrawalRequest.findMany({
      where: { outletId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: requestsAt.skip,
      take: requestsAt.take,
    }),
    prisma.withdrawalRequest.count({ where: { outletId } }),
    prisma.withdrawalRequest.findFirst({ where: { outletId, status: "REQUESTED" } }),
    prisma.outletLedgerEntry.findMany({
      where: { outletId, kind: { in: EARNED_KINDS }, createdAt: { gte: daysAgo(30) } },
      select: { createdAt: true, amount: true },
    }),
  ]);
  // One group per delivered order, newest first; withdrawals and adjustments stand alone.
  const { groups } = statement;
  const now = new Date();

  const tiles = [
    { label: "Available to withdraw", value: rupees(wallet.withdrawable), hint: "Earnings past the return window, less any open request" },
    { label: "In return window", value: (wallet.pending < 0 ? "−" : "") + rupees(wallet.pending), hint: "Plants 48 hours after delivery, anything else 7 days" },
    { label: "Requested", value: wallet.requested ? rupees(wallet.requested) : "—", hint: open ? `Asked on ${date.format(open.createdAt)}` : "No request waiting" },
    wallet.balance < 0
      ? { label: "You owe", value: rupees(wallet.balance), hint: "Cash your riders kept, more than your earnings", tone: "warning" as const }
      : { label: "Total balance", value: rupees(wallet.balance), hint: "Everything Peace Nursery owes you" },
  ];

  return (
    <>
      <PageHeader
        title="Earnings"
        description="Online payments go to Peace Nursery. Each delivered order adds your share here after commission, taxes and fees; cash your rider keeps comes off. Once the return window closes, ask to withdraw and Peace Nursery pays you by bank transfer, UPI or cash."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((t) => (
          <StatTile key={t.label} {...t} />
        ))}
      </div>

      <Panel title="Earned, last 30 days" description="Your share of each delivered order, after commission, taxes and fees.">
        <DailyBars label="Earned" money points={perDay(earned.map((e) => ({ at: e.createdAt, value: e.amount / 100 })), 30)} />
      </Panel>

      <Panel title="Withdraw">
        {open ? (
          <Notice
            title={`You asked for ${rupees(open.amount)} on ${date.format(open.createdAt)}`}
            action={canWithdraw && <CancelWithdrawalButton slug={slug} requestId={open.id} />}
          >
            <p>Peace Nursery will pay it and it will show here.</p>
            <p className="mt-1 whitespace-pre-wrap">To: {open.payoutDetails}</p>
          </Notice>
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

      {requestCount > 0 && (
        <Panel title="Your withdrawal requests" bodyClassName="p-0">
          <ul className="divide-y text-sm">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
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
          <AdminPagination
            page={requestsAt.page}
            totalPages={requestsAt.pages(requestCount)}
            total={requestCount}
            pathname={`/outlet/${slug}/earnings`}
            searchParams={search}
            param="requestsPage"
            noun={["request", "requests"]}
          />
        </Panel>
      )}

      <Panel
        title="Statement"
        description="Each delivered order, line by line. Open one to see where every rupee went."
        bodyClassName="p-0"
      >
        {groups.length === 0 ? (
          <EmptyRow message="Nothing here yet" hint="Your first delivered order shows up here, line by line." />
        ) : (
          <ul className="divide-y text-sm">
            {groups.map((g) => {
              const net = g.entries.reduce((s, e) => s + e.amount, 0);
              const first = g.entries[g.entries.length - 1];
              if (!g.orderNumber) {
                return (
                  <li key={g.key} className="flex flex-wrap justify-between gap-3 px-5 py-3">
                    <span>
                      {date.format(first.createdAt)} · <span className="font-medium">{LEDGER_KIND_LABELS[first.kind] ?? first.kind}</span>
                      {first.note && <span className="text-muted-foreground"> · {first.note}</span>}
                      <span className="block text-xs text-muted-foreground">{LEDGER_KIND_EXPLAINED[first.kind]}</span>
                    </span>
                    <span className={`tabular-nums ${net < 0 ? "text-muted-foreground" : "font-semibold"}`}>{signed(net)}</span>
                  </li>
                );
              }
              const release = first.releaseAt;
              const lines = [...g.entries].sort((a, b) => LEDGER_LINE_ORDER.indexOf(a.kind) - LEDGER_LINE_ORDER.indexOf(b.kind));
              return (
                <li key={g.key}>
                  <details className="group">
                    <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-muted/40">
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
                      <span className={`tabular-nums ${net < 0 ? "text-muted-foreground" : "font-semibold"}`}>{signed(net)}</span>
                    </summary>
                    <ul className="space-y-2 bg-muted/30 py-3 pr-5 pl-11">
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
        <AdminPagination
          page={statementAt.page}
          totalPages={statementAt.pages(statement.total)}
          total={statement.total}
          pathname={`/outlet/${slug}/earnings`}
          searchParams={search}
          noun={["row", "rows"]}
        />
      </Panel>
    </>
  );
}
