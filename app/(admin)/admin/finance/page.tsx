export const dynamic = "force-dynamic";

import Link from "next/link";
import { EntityPeek } from "@/components/shared/entity-peek";
import { DetailTabs } from "@/components/admin/detail-blocks";
import { prisma } from "@/lib/prisma";
import { can, requirePermissionOrRedirect } from "@/lib/auth-guard";
import { ledgerPage, walletSummary } from "@/lib/settlement";
import { pageSlice } from "@/lib/validation";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { byOutlet, reportLines, reportRange } from "@/lib/finance-report";
import { ChevronDown } from "lucide-react";
import {
  ADMIN_ITEMS_PER_PAGE,
  DEFAULT_COMMISSION_PERCENT,
  LEDGER_KIND_EXPLAINED,
  LEDGER_KIND_LABELS,
  LEDGER_LINE_ORDER,
  WITHDRAWAL_METHODS,
} from "@/lib/constants";
import { EmptyRow, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { AdjustForm, CommissionInput, PayWithdrawalForm } from "@/components/admin/finance-forms";

// Paise in, rupees out: two decimals only when there are any.
const rupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", paise % 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {})}`;
const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });

const TABS = [
  { value: "payouts", label: "Wallets & payouts" },
  { value: "report", label: "Sales report" },
  { value: "commission", label: "Commission" },
  { value: "ledger", label: "Ledger" },
] as const;
type Tab = (typeof TABS)[number]["value"];

const signed = (paise: number) => `${paise < 0 ? "−" : "+"}${rupees(Math.abs(paise))}`;
const pct = (part: number, of: number) => `${Number(((Math.abs(part) / of) * 100).toFixed(2))}%`;
/** Deductions charged at a rate: what the rate is a share of, so the % can be checked at a glance. */
const RATE_BASE: Record<string, "SALE" | "COMMISSION"> = { COMMISSION: "SALE", TCS: "SALE", TDS: "SALE", COMMISSION_GST: "COMMISSION" };
/** Ledger rows per page: an order row with all its lines counts as one. */
const LEDGER_PER_PAGE = 25;

const num = "px-4 py-2.5 text-right tabular-nums";
const select = "h-8 rounded-lg border border-input bg-transparent px-2 text-sm";

/**
 * Money with partner outlets (plan §8, §9.2): where each partner's balance
 * stands and how it's paid, corrections, commission by category, and what
 * was delivered in a date range — with the lines as CSV. One tab at a time,
 * in the URL, and only the open tab's data is loaded.
 */
export default async function FinancePage(props: PageProps<"/admin/finance">) {
  await requirePermissionOrRedirect("finance", "read");
  const canEdit = await can("finance", "update");
  const params = (await props.searchParams) ?? {};
  const tab: Tab = TABS.some((t) => t.value === params.tab) ? (params.tab as Tab) : "payouts";
  const range = reportRange(params.from as string | undefined, params.to as string | undefined);

  const str = (k: string) => (typeof params[k] === "string" ? (params[k] as string).slice(0, 100) : "");
  const filters = { outlet: str("outlet"), market: str("market"), category: str("category") };
  const ledgerAt = pageSlice(params.page, LEDGER_PER_PAGE);
  const decidedAt = pageSlice(params.paidPage, ADMIN_ITEMS_PER_PAGE);
  const [partners, categories, ledger, lines, outlets, markets, openRequests, decided, decidedTotal] = await Promise.all([
    prisma.outlet.findMany({
      where: { type: "PARTNER", status: { in: ["ACTIVE", "SUSPENDED", "APPLIED"] } },
      select: { id: true, name: true, status: true, codEnabled: true },
      orderBy: { name: "asc" },
    }),
    prisma.category.findMany({
      where: { ownerOutletId: null, parentId: null },
      select: {
        id: true,
        name: true,
        commissionRate: true,
        children: { where: { ownerOutletId: null }, select: { id: true, name: true, commissionRate: true }, orderBy: { sortOrder: "asc" } },
      },
      orderBy: { sortOrder: "asc" },
    }),
    tab === "ledger"
      ? ledgerPage({ outletId: filters.outlet || undefined, skip: ledgerAt.skip, take: ledgerAt.take })
      : { groups: [], total: 0 },
    tab === "report" ? reportLines(range.start, range.end, filters) : [],
    tab === "report"
      ? prisma.outlet.findMany({ where: { status: { not: "APPLIED" } }, select: { id: true, name: true }, orderBy: { name: "asc" } })
      : [],
    tab === "report" ? prisma.market.findMany({ select: { slug: true, name: true }, orderBy: { sortOrder: "asc" } }) : [],
    prisma.withdrawalRequest.findMany({
      where: { status: "REQUESTED" },
      include: { outlet: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    tab === "payouts"
      ? prisma.withdrawalRequest.findMany({
          where: { status: { in: ["PAID", "REJECTED"] } },
          include: { outlet: { select: { name: true } } },
          orderBy: [{ decidedAt: "desc" }, { id: "desc" }],
          skip: decidedAt.skip,
          take: decidedAt.take,
        })
      : [],
    tab === "payouts" ? prisma.withdrawalRequest.count({ where: { status: { in: ["PAID", "REJECTED"] } } }) : 0,
  ]);
  const summaries = new Map(await Promise.all(partners.map(async (p) => [p.id, await walletSummary(p.id)] as const)));
  // Requests can come from an outlet that is no longer listed above (closed).
  for (const r of openRequests) {
    if (!summaries.has(r.outlet.id)) summaries.set(r.outlet.id, await walletSummary(r.outlet.id));
  }

  const wallets = partners.map((p) => summaries.get(p.id)!);
  const asked = openRequests.reduce((t, r) => t + r.amount, 0);
  const withdrawable = wallets.reduce((t, w) => t + Math.max(0, w.available), 0);
  const held = wallets.reduce((t, w) => t + w.pending, 0);
  const inDebt = wallets.filter((w) => w.balance < 0).length;

  const report = byOutlet(lines);
  const total = report.reduce(
    (t, r) => ({ sales: t.sales + r.sales, fees: t.fees + r.fees, supply: t.supply + r.supply, commission: t.commission + r.commission }),
    { sales: 0, fees: 0, supply: 0, commission: 0 }
  );
  const csv = `/api/admin/finance/export?${new URLSearchParams({ from: range.from, to: range.to, ...filters })}`;

  const { groups } = ledger;
  // Totals over the whole ledger (or one partner), not just the lines shown.
  const ledgerWhere = filters.outlet ? { outletId: filters.outlet } : {};
  const [sumIn, sumOut] =
    tab === "ledger"
      ? await Promise.all([
          prisma.outletLedgerEntry.aggregate({ where: { ...ledgerWhere, amount: { gt: 0 } }, _sum: { amount: true } }),
          prisma.outletLedgerEntry.aggregate({ where: { ...ledgerWhere, amount: { lt: 0 } }, _sum: { amount: true } }),
        ])
      : [];
  const moneyIn = sumIn?._sum.amount ?? 0;
  const moneyOut = sumOut?._sum.amount ?? 0;
  const actorIds = [...new Set(groups.flatMap((g) => g.entries.map((e) => e.createdBy)).filter((id): id is string => !!id))];
  const actors = new Map(
    actorIds.length
      ? (await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true, email: true } })).map(
          (u) => [u.id, u.name ?? u.email ?? "an admin"] as const
        )
      : []
  );
  const now = new Date();

  return (
    <>
      <PageHeader
        title="Finance"
        description="Each partner has a wallet: delivered orders add their share after commission and fees, cash their delivery people kept comes off, and earnings become withdrawable once the return window closes."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Waiting to be paid"
          value={rupees(asked)}
          hint={`${openRequests.length} withdrawal request${openRequests.length === 1 ? "" : "s"}`}
          tone={openRequests.length ? "warning" : "default"}
          href={tab === "payouts" ? undefined : "/admin/finance"}
        />
        <StatTile label="Withdrawable" value={rupees(withdrawable)} hint="Partners could ask for this now" />
        <StatTile label="In return window" value={rupees(held)} hint="Becomes withdrawable later" />
        <StatTile
          label="Partners in debt"
          value={inDebt}
          hint="Cash their delivery people kept is more than they earned"
          tone={inDebt ? "warning" : "default"}
        />
      </div>

      <DetailTabs
        tabs={TABS.map((t) => ({ ...t, count: t.value === "payouts" && openRequests.length ? openRequests.length : undefined }))}
        active={tab}
        pathname="/admin/finance"
        searchParams={{ tab: params.tab }}
      />

      {tab === "payouts" && (
        <>
          <Panel
            title="Withdrawal requests"
            description="Pay outside the app (cash, bank transfer or UPI), then record it here. That takes it off their wallet and is audited."
            bodyClassName="p-0"
          >
            {openRequests.length === 0 ? (
              <p className="px-5 py-4 text-sm text-muted-foreground">No one is waiting to be paid.</p>
            ) : (
              <ul className="divide-y text-sm">
                {openRequests.map((r) => {
                  const w = summaries.get(r.outlet.id);
                  const short = w && w.available < r.amount;
                  return (
                    <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
                      <div className="min-w-0 space-y-1">
                        <p>
                          <EntityPeek kind="outlet" id={r.outlet.id} href={`/admin/outlets/${r.outlet.id}`} className="font-medium hover:underline">
                            {r.outlet.name}
                          </EntityPeek>{" "}
                          asks for{" "}
                          <span className="font-semibold tabular-nums">{rupees(r.amount)}</span>
                          <span className="text-muted-foreground"> · {date.format(r.createdAt)}</span>
                        </p>
                        <p className="whitespace-pre-wrap text-muted-foreground">Pay to: {r.payoutDetails}</p>
                        {r.note && <p className="text-muted-foreground">Note: {r.note}</p>}
                        {w && (
                          <p className={short ? "font-medium text-pn-danger-ink" : "text-xs text-muted-foreground"}>
                            Available now {rupees(w.available)}
                            {short && " · less than asked: a complaint or cash came off since. Check before paying."}
                          </p>
                        )}
                      </div>
                      {canEdit && <PayWithdrawalForm requestId={r.id} amountLabel={rupees(r.amount)} />}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel title="Partner wallets" bodyClassName="p-0">
            {partners.length === 0 ? (
              <EmptyRow message="No partner outlets yet" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b">
                      <th className="px-4 py-2 font-medium">Outlet</th>
                      <th className="px-4 py-2 text-right font-medium">Available</th>
                      <th className="px-4 py-2 text-right font-medium">In return window</th>
                      <th className="px-4 py-2 text-right font-medium">Requested</th>
                      <th className="px-4 py-2 text-right font-medium">Balance</th>
                      <th className="px-4 py-2 font-medium" />
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {partners.map((p) => {
                      const s = summaries.get(p.id)!;
                      return (
                        <tr key={p.id} className="align-top">
                          <td className="px-4 py-3">
                            <p className="font-medium">{p.name}</p>
                            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                              <StatusPill status={p.status} />
                              COD {p.codEnabled ? "on" : "off"}
                            </p>
                          </td>
                          <td className={`px-4 py-3 text-right font-medium tabular-nums ${s.available < 0 ? "text-pn-danger" : ""}`}>
                            {s.available < 0 ? `owes ${rupees(-s.available)}` : rupees(s.available)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">{rupees(s.pending)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{s.requested ? rupees(s.requested) : "—"}</td>
                          <td className={`px-4 py-3 text-right tabular-nums ${s.balance < 0 ? "text-pn-danger" : ""}`}>
                            {s.balance < 0 ? `owes ${rupees(-s.balance)}` : rupees(s.balance)}
                          </td>
                          <td className="px-4 py-3">
                            {canEdit && (
                              <div className="flex justify-end">
                                <AdjustForm outletId={p.id} outletName={p.name} balanceLabel={s.balance < 0 ? `owes ${rupees(-s.balance)}` : rupees(s.balance)} />
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          {decidedTotal > 0 && (
            <Panel title="Paid and rejected withdrawals" description="Newest first." bodyClassName="p-0">
              <ul className="divide-y text-sm">
                {decided.map((r) => (
                  <li key={r.id} className="flex flex-wrap justify-between gap-3 px-5 py-2.5">
                    <span>
                      <span className="text-muted-foreground">{r.decidedAt ? date.format(r.decidedAt) : ""}</span> ·{" "}
                      <EntityPeek kind="outlet" id={r.outletId} href={`/admin/outlets/${r.outletId}`} className="hover:underline">
                        {r.outlet.name}
                      </EntityPeek>{" "}
                      ·{" "}
                      {r.status === "PAID"
                        ? `paid by ${WITHDRAWAL_METHODS[r.method as keyof typeof WITHDRAWAL_METHODS] ?? r.method} · ref ${r.reference}`
                        : `rejected · ${r.adminNote}`}
                      {r.status === "PAID" && r.adminNote && <span className="text-muted-foreground"> · {r.adminNote}</span>}
                    </span>
                    <span className={`tabular-nums ${r.status === "PAID" ? "font-medium" : "text-muted-foreground line-through"}`}>
                      {rupees(r.amount)}
                    </span>
                  </li>
                ))}
              </ul>
              <AdminPagination
                page={decidedAt.page}
                totalPages={decidedAt.pages(decidedTotal)}
                total={decidedTotal}
                pathname="/admin/finance"
                searchParams={params}
                param="paidPage"
                noun={["withdrawal", "withdrawals"]}
              />
            </Panel>
          )}
        </>
      )}

      {tab === "report" && (
        <Panel
          title="Delivered in a date range"
          description={`${range.from} to ${range.to}, by outlet. Sales are what customers paid; supply and commission are frozen when a partner delivers.`}
          bodyClassName="p-0"
        >
          <form className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3">
            <input type="hidden" name="tab" value="report" />
            <Input type="date" name="from" defaultValue={range.from} aria-label="From" className="h-8 w-36" />
            <Input type="date" name="to" defaultValue={range.to} aria-label="To" className="h-8 w-36" />
            <select name="outlet" defaultValue={filters.outlet} aria-label="Outlet" className={select}>
              <option value="">All outlets</option>
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            <select name="market" defaultValue={filters.market} aria-label="City" className={select}>
              <option value="">All cities</option>
              {markets.map((m) => (
                <option key={m.slug} value={m.slug}>
                  {m.name}
                </option>
              ))}
            </select>
            <select name="category" defaultValue={filters.category} aria-label="Category" className={select}>
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            <Button type="submit" variant="outline">
              Show
            </Button>
            <Button variant="ghost" asChild className="sm:ml-auto">
              <Link href={csv}>Download CSV</Link>
            </Button>
          </form>
          {report.length === 0 ? (
            <EmptyRow message="Nothing delivered in this range" hint="Widen the dates or clear a filter." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-4 py-2 font-medium">Outlet</th>
                    <th className="px-4 py-2 text-right font-medium">Sales</th>
                    <th className="px-4 py-2 text-right font-medium">Delivery fees</th>
                    <th className="px-4 py-2 text-right font-medium">Supply owed</th>
                    <th className="px-4 py-2 text-right font-medium">Commission</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {report.map((r) => (
                    <tr key={r.outlet}>
                      <td className="px-4 py-2.5">
                        {r.outlet} <span className="text-xs text-muted-foreground">{r.type === "OWN" ? "own" : "partner"}</span>
                      </td>
                      <td className={num}>{rupees(r.sales)}</td>
                      <td className={num}>{rupees(r.fees)}</td>
                      <td className={num}>{rupees(r.supply)}</td>
                      <td className={num}>{rupees(r.commission)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-border font-semibold">
                    <td className="px-4 py-2.5">Total</td>
                    <td className={num}>{rupees(total.sales)}</td>
                    <td className={num}>{rupees(total.fees)}</td>
                    <td className={num}>{rupees(total.supply)}</td>
                    <td className={num}>{rupees(total.commission)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Panel>
      )}

      {tab === "commission" && (
        <Panel
          title="Category commission (the fallback)"
          description={`Each product can have its own terms (percent, flat ₹, min and max), agreed on Approvals or set on the product page. These rates apply to outlet products without their own terms: a subcategory left blank uses its parent's, and blank everywhere is ${DEFAULT_COMMISSION_PERCENT}%. Orders keep the terms they were placed under.`}
          bodyClassName="p-0"
        >
          <ul className="divide-y text-sm">
            {categories.flatMap((c) => [
              { ...c, depth: 0, inherited: DEFAULT_COMMISSION_PERCENT },
              ...c.children.map((k) => ({
                ...k,
                depth: 1,
                inherited: c.commissionRate === null ? DEFAULT_COMMISSION_PERCENT : Number(c.commissionRate),
              })),
            ]).map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-2">
                <span className={c.depth ? "pl-5 text-muted-foreground" : "font-medium"}>{c.name}</span>
                {canEdit ? (
                  <CommissionInput
                    categoryId={c.id}
                    percent={c.commissionRate === null ? null : Number(c.commissionRate)}
                    fallback={c.inherited}
                  />
                ) : (
                  <span>{c.commissionRate === null ? `${c.inherited}%` : `${Number(c.commissionRate)}%`}</span>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {tab === "ledger" && (
        <Panel
          title="Ledger"
          description="Every money movement in partner wallets, newest first, one row per delivered order. Open an order to see where every rupee went."
          bodyClassName="p-0"
        >
          <form className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3">
            <input type="hidden" name="tab" value="ledger" />
            <select name="outlet" defaultValue={filters.outlet} aria-label="Outlet" className={select}>
              <option value="">All partners</option>
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <Button type="submit" variant="outline">
              Show
            </Button>
            {ledger.total > 0 && (
              <p className="text-sm text-muted-foreground tabular-nums sm:ml-auto">
                All time: In<span className="font-medium text-pn-green-700">{signed(moneyIn)}</span> · Out{" "}
                <span className="font-medium text-foreground">{signed(moneyOut)}</span> · Net{" "}
                <span className="font-semibold text-foreground">{signed(moneyIn + moneyOut)}</span>
              </p>
            )}
          </form>
          {groups.length === 0 ? (
            <EmptyRow message="No money has moved yet" />
          ) : (
            <ul className="divide-y text-sm">
              {groups.map((g) => {
                const net = g.entries.reduce((s, e) => s + e.amount, 0);
                const first = g.entries[g.entries.length - 1];
                if (!g.orderNumber) {
                  const by = first.createdBy ? actors.get(first.createdBy) : null;
                  return (
                    <li key={g.key} className="flex flex-wrap justify-between gap-3 px-5 py-3">
                      <span>
                        <span className="text-muted-foreground">{date.format(first.createdAt)}</span> · {first.outlet.name} ·{" "}
                        <span className="font-medium">{LEDGER_KIND_LABELS[first.kind] ?? first.kind}</span>
                        {first.note && <span className="text-muted-foreground"> · {first.note}</span>}
                        <span className="block text-xs text-muted-foreground">
                          {LEDGER_KIND_EXPLAINED[first.kind]}
                          {by && ` Recorded by ${by}.`}
                        </span>
                      </span>
                      <span className={`tabular-nums ${net < 0 ? "text-muted-foreground" : "font-semibold text-pn-green-700"}`}>
                        {signed(net)}
                      </span>
                    </li>
                  );
                }
                const lines = [...g.entries].sort((a, b) => LEDGER_LINE_ORDER.indexOf(a.kind) - LEDGER_LINE_ORDER.indexOf(b.kind));
                const total = (kind: string) => g.entries.filter((e) => e.kind === kind).reduce((s, e) => s + Math.abs(e.amount), 0);
                // Rates apply to what the customer paid for the partner's products: sale less its own coupon.
                const coupon = total("SHOP_COUPON");
                const base = { SALE: total("SALE") - coupon, COMMISSION: total("COMMISSION") };
                const gross = g.entries.reduce((s, e) => s + Math.max(0, e.amount), 0);
                const off = gross - net;
                const cod = g.entries.some((e) => e.kind === "COD_CASH");
                const release = g.entries.find((e) => e.releaseAt)?.releaseAt;
                const orderId = g.entries.find((e) => e.delivery)?.delivery?.order.id;
                return (
                  <li key={g.key}>
                    <details className="group">
                      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-muted/40">
                        <span className="flex items-center gap-2">
                          <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                          <span>
                            <span className="text-muted-foreground">{date.format(first.createdAt)}</span> · {first.outlet.name} · Order{" "}
                            <span className="font-mono text-xs">{g.orderNumber}</span>
                            <span className="block text-xs text-muted-foreground">
                              {cod ? "Cash on delivery" : "Paid online"}
                              {release && (release > now ? ` · withdrawable from ${date.format(release)}` : " · withdrawable")}
                            </span>
                          </span>
                        </span>
                        <span className="text-right tabular-nums">
                          <span className={net < 0 ? "text-muted-foreground" : "font-semibold text-pn-green-700"}>{signed(net)}</span>
                          {gross > 0 && (
                            <span className="block text-xs text-muted-foreground">
                              {rupees(gross)} in, {rupees(off)} off ({pct(off, gross)})
                            </span>
                          )}
                        </span>
                      </summary>
                      <ul className="space-y-2 bg-muted/30 py-3 pr-5 pl-11">
                        {lines.map((e) => {
                          const of = RATE_BASE[e.kind];
                          return (
                            <li key={e.id} className="flex justify-between gap-4">
                              <span>
                                {LEDGER_KIND_LABELS[e.kind] ?? e.kind}
                                {of && base[of] > 0 && (
                                  <span className="text-muted-foreground">
                                    {" "}
                                    · {pct(e.amount, base[of])} of {of === "COMMISSION" ? "commission" : coupon ? "sale after coupon" : "sale"}
                                  </span>
                                )}
                                {e.note && <span className="text-muted-foreground"> · {e.note}</span>}
                                <span className="block text-xs text-muted-foreground">{LEDGER_KIND_EXPLAINED[e.kind]}</span>
                              </span>
                              <span className={`shrink-0 tabular-nums ${e.amount < 0 ? "text-muted-foreground" : ""}`}>
                                {e.kind === "PLATFORM_DISCOUNT" ? "₹0" : signed(e.amount)}
                              </span>
                            </li>
                          );
                        })}
                        <li className="flex justify-between gap-4 border-t border-border pt-2 font-medium">
                          <span>Net to wallet</span>
                          <span className="tabular-nums">{signed(net)}</span>
                        </li>
                        <li>
                          {orderId ? (
                            <EntityPeek kind="order" id={orderId} href={`/admin/orders/${orderId}`} className="text-xs underline">
                              Open order {g.orderNumber}
                            </EntityPeek>
                          ) : (
                            <Link href={`/admin/orders?search=${encodeURIComponent(g.orderNumber)}`} className="text-xs underline">
                              Open order {g.orderNumber}
                            </Link>
                          )}
                        </li>
                      </ul>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
          <AdminPagination
            page={ledgerAt.page}
            totalPages={ledgerAt.pages(ledger.total)}
            total={ledger.total}
            pathname="/admin/finance"
            searchParams={params}
            noun={["row", "rows"]}
          />
        </Panel>
      )}
    </>
  );
}
