export const dynamic = "force-dynamic";

import { Check } from "lucide-react";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { walletSummary } from "@/lib/settlement";
import { pageSlice } from "@/lib/validation";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { daysAgo } from "@/lib/outlet-products";
import {
  MIN_WITHDRAWAL_RUPEES,
  OPEN_WITHDRAWALS,
  WITHDRAWAL_METHODS,
  WITHDRAWAL_STATUS_LABELS,
} from "@/lib/constants";
import { Notice, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { CancelWithdrawalButton, WithdrawForm } from "@/components/outlet/withdraw-form";
import { DailyBars, perDay } from "@/components/shared/charts";
import { BusyTimesPanels, TopProductsPanel } from "@/components/shared/management-insights";
import { OwnShopSales } from "@/components/outlet/own-shop-sales";
import { cn } from "@/lib/utils";
import { Ledger } from "@/components/shared/ledger";

const rupees = (paise: number) => `₹${(Math.abs(paise) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const signedOrZero = (paise: number) => `${paise < 0 ? "−" : ""}${rupees(paise)}`;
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
    return <OwnShopSales outletId={outletId} slug={slug} />;
  }

  const requestsAt = pageSlice(search.requestsPage, 10);
  const pathname = `/outlet/${slug}/earnings`;
  const [wallet, requests, requestCount, open, earned] = await Promise.all([
    walletSummary(outletId),
    prisma.withdrawalRequest.findMany({
      where: { outletId, status: { notIn: OPEN_WITHDRAWALS } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: requestsAt.skip,
      take: requestsAt.take,
    }),
    prisma.withdrawalRequest.count({ where: { outletId, status: { notIn: OPEN_WITHDRAWALS } } }),
    prisma.withdrawalRequest.findFirst({ where: { outletId, status: { in: OPEN_WITHDRAWALS } } }),
    prisma.outletLedgerEntry.findMany({
      where: { outletId, kind: { in: EARNED_KINDS }, createdAt: { gte: daysAgo(30) } },
      select: { createdAt: true, amount: true },
    }),
  ]);
  const canAsk = !open && canWithdraw && wallet.withdrawable >= MIN_WITHDRAWAL_RUPEES * 100;

  return (
    <>
      <PageHeader
        title="Earnings"
        description="Online payments go to Peace Nursery, and your share of each delivered order is added here after commission, taxes and fees. Cash your delivery people keep comes off."
      />

      <section className={cn("rounded-3xl p-5 sm:p-7", wallet.balance < 0 ? "bg-pn-danger-tint" : "bg-pn-marigold")}>
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <h2 className="text-[0.9375rem] font-semibold">{wallet.balance < 0 ? "You owe Peace Nursery" : "You can withdraw"}</h2>
            <p className={`mt-2 text-5xl leading-none font-extrabold tracking-[-0.03em] tabular-nums sm:text-6xl ${wallet.balance < 0 ? "text-pn-danger-ink" : "text-pn-charcoal"}`}>
              {rupees(wallet.balance < 0 ? wallet.balance : wallet.withdrawable)}
            </p>
          </div>
          {canAsk ? (
            <WithdrawForm
              slug={slug}
              withdrawableRupees={Math.floor(wallet.withdrawable / 100)}
              minRupees={MIN_WITHDRAWAL_RUPEES}
              savedDetails={outlet.payoutDetails}
            />
          ) : (
            <p className="max-w-[40ch] text-sm">
              {open
                ? "You can ask again once the open request is paid, declined or cancelled."
                : !canWithdraw
                  ? "Only the owner or a manager can withdraw."
                  : wallet.balance < 0
                    ? "Your delivery people kept more cash than you've earned. New orders bring this down."
                    : `You can withdraw once ₹${MIN_WITHDRAWAL_RUPEES} is free.`}
            </p>
          )}
        </div>
        <dl className="mt-6 grid gap-4 border-t border-pn-charcoal/15 pt-5 text-sm sm:grid-cols-3">
          {(
            [
              ["Whole balance", signedOrZero(wallet.balance), "Everything in your wallet"],
              ["On hold", signedOrZero(wallet.pending), "Free 48 hours after a plant is delivered, 7 days for anything else"],
              ["Asked for", rupees(wallet.requested), open ? `On ${date.format(open.createdAt)}` : "No open request"],
            ] as const
          ).map(([label, value, hint]) => (
            <div key={label}>
              <dt className="font-medium">{label}</dt>
              <dd className="mt-0.5 text-xl font-extrabold tracking-tight tabular-nums">{value}</dd>
              <dd className="text-[0.8125rem]">{hint}</dd>
            </div>
          ))}
        </dl>
      </section>

      {open && (
        <Panel
          title={`Your request for ${rupees(open.amount)}`}
          actions={canWithdraw && open.status === "REQUESTED" && <CancelWithdrawalButton slug={slug} requestId={open.id} amount={rupees(open.amount)} />}
        >
          <ol className="grid gap-0 sm:grid-cols-3">
            {(
              [
                ["You asked", date.format(open.createdAt), true],
                [
                  "Peace Nursery approves",
                  open.approvedAt ? date.format(open.approvedAt) : "They check it and tell you",
                  open.status === "APPROVED",
                ],
                ["Money sent", open.status === "APPROVED" ? "On its way. You'll get the reference here." : "After approval", false],
              ] as const
            ).map(([label, hint, done], i) => (
              <li key={label} className="relative flex gap-3 pb-5 last:pb-0 sm:flex-col sm:pr-4 sm:pb-0">
                {i < 2 && <span aria-hidden className={`absolute top-8 bottom-1 left-[0.9375rem] w-0.5 sm:top-[0.9375rem] sm:right-1 sm:bottom-auto sm:left-10 sm:h-0.5 sm:w-auto ${done ? "bg-pn-green-600" : "bg-pn-neutral-300"}`} />}
                <span
                  aria-hidden
                  className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold ${done ? "bg-pn-green-600 text-white" : "bg-pn-neutral-200 text-pn-neutral-700"}`}
                >
                  {done ? <Check className="size-4" /> : i + 1}
                </span>
                <span className="text-sm">
                  <span className="block font-semibold">
                    {label}
                    <span className="sr-only">{done ? " (done)" : " (not yet)"}</span>
                  </span>
                  <span className="block text-pn-neutral-650">{hint}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-5 border-t border-pn-neutral-200 pt-4 text-sm [overflow-wrap:anywhere] text-pn-neutral-700">Paid to {open.payoutDetails}</p>
        </Panel>
      )}

      <Panel title="Earned, last 30 days" description="Your share of each delivered order, after commission, taxes and fees.">
        <DailyBars label="Earned" money points={perDay(earned.map((e) => ({ at: e.createdAt, value: e.amount / 100 })), 30)} />
      </Panel>

      <TopProductsPanel outletId={outletId} href={(p) => `/outlet/${slug}/stock?search=${encodeURIComponent(p.name)}`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <BusyTimesPanels outletId={outletId} />
      </div>

      {requestCount > 0 && (
        <Panel title="Past withdrawals" bodyClassName="p-0">
          <ul className="divide-y divide-pn-neutral-200 border-t border-pn-neutral-200 text-sm">
            {requests.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-4 px-5 py-3.5">
                <span className="min-w-0">
                  <span className={`block font-semibold tabular-nums ${r.status === "PAID" ? "" : "text-pn-neutral-650"}`}>{rupees(r.amount)}</span>
                  <span className="block [overflow-wrap:anywhere] text-pn-neutral-650">
                    {r.status === "PAID"
                      ? `${WITHDRAWAL_METHODS[r.method as keyof typeof WITHDRAWAL_METHODS] ?? r.method ?? ""} on ${date.format(r.decidedAt ?? r.createdAt)}${r.reference ? ` · ref ${r.reference}` : ""}`
                      : r.status === "REJECTED"
                        ? (r.adminNote ?? "No reason given")
                        : `You cancelled it on ${date.format(r.decidedAt ?? r.createdAt)}`}
                  </span>
                </span>
                <StatusPill status={r.status} label={WITHDRAWAL_STATUS_LABELS[r.status]} />
              </li>
            ))}
          </ul>
          <AdminPagination
            page={requestsAt.page}
            totalPages={requestsAt.pages(requestCount)}
            total={requestCount}
            pathname={pathname}
            searchParams={search}
            param="requestsPage"
            noun={["withdrawal", "withdrawals"]}
          />
        </Panel>
      )}

      <Ledger viewer="shop" title="Ledger" outletId={outletId} pathname={pathname} searchParams={search} csv={`/api/ledger?shop=${slug}`} />
    </>
  );
}
