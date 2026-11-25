export const dynamic = "force-dynamic";

import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { can, requirePermissionOrRedirect } from "@/lib/auth-guard";
import { walletSummary } from "@/lib/settlement";
import { byOutlet, reportLines, reportRange } from "@/lib/finance-report";
import { DEFAULT_COMMISSION_PERCENT, LEDGER_KIND_LABELS, WITHDRAWAL_METHODS } from "@/lib/constants";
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
  const [partners, categories, recent, lines, outlets, markets, openRequests, decided] = await Promise.all([
    prisma.outlet.findMany({
      where: { type: "PARTNER", status: { in: ["ACTIVE", "SUSPENDED", "APPLIED"] } },
      select: { id: true, name: true, status: true, codEnabled: true },
      orderBy: { name: "asc" },
    }),
    prisma.category.findMany({
      where: { ownerOutletId: null, parentId: null },
      select: { id: true, name: true, commissionRate: true },
      orderBy: { sortOrder: "asc" },
    }),
    tab === "ledger"
      ? prisma.outletLedgerEntry.findMany({
          include: { outlet: { select: { name: true } }, delivery: { select: { order: { select: { orderNumber: true } } } } },
          orderBy: { createdAt: "desc" },
          take: 100,
        })
      : [],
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
          orderBy: { decidedAt: "desc" },
          take: 20,
        })
      : [],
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

  return (
    <>
      <PageHeader
        title="Finance"
        description="Each partner has a wallet: delivered orders add their share after commission and fees, cash their riders kept comes off, and earnings become withdrawable once the return window closes."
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
          hint="Cash their riders kept is more than they earned"
          tone={inDebt ? "warning" : "default"}
        />
      </div>

      <nav aria-label="Finance sections" className="-mb-2 flex gap-1 overflow-x-auto border-b border-border">
        {TABS.map((t) => (
          <Link
            key={t.value}
            href={t.value === "payouts" ? "/admin/finance" : `/admin/finance?tab=${t.value}`}
            aria-current={tab === t.value ? "page" : undefined}
            className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm whitespace-nowrap transition-colors ${
              tab === t.value
                ? "border-primary font-semibold text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
            {t.value === "payouts" && openRequests.length > 0 && (
              <span className="ml-1.5 rounded-full bg-pn-gold-100 px-1.5 text-xs tabular-nums">{openRequests.length}</span>
            )}
          </Link>
        ))}
      </nav>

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
                          <span className="font-medium">{r.outlet.name}</span> asks for{" "}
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
                                <AdjustForm outletId={p.id} />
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

          {decided.length > 0 && (
            <Panel title="Paid and rejected withdrawals" description="The last 20." bodyClassName="p-0">
              <ul className="divide-y text-sm">
                {decided.map((r) => (
                  <li key={r.id} className="flex flex-wrap justify-between gap-3 px-5 py-2.5">
                    <span>
                      <span className="text-muted-foreground">{r.decidedAt ? date.format(r.decidedAt) : ""}</span> · {r.outlet.name} ·{" "}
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
          title="Commission on outlet products"
          description={`Per platform category. Blank uses the default, ${DEFAULT_COMMISSION_PERCENT}%. Applies to deliveries from now on.`}
          bodyClassName="p-0"
        >
          <ul className="divide-y text-sm">
            {categories.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-2">
                <span>{c.name}</span>
                {canEdit ? (
                  <CommissionInput
                    categoryId={c.id}
                    percent={c.commissionRate === null ? null : Number(c.commissionRate)}
                    fallback={DEFAULT_COMMISSION_PERCENT}
                  />
                ) : (
                  <span>{c.commissionRate === null ? `${DEFAULT_COMMISSION_PERCENT}%` : `${Number(c.commissionRate)}%`}</span>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {tab === "ledger" && (
        <Panel title="Ledger" description="The last 100 money movements across partner wallets." bodyClassName="p-0">
          {recent.length === 0 ? (
            <EmptyRow message="No money has moved yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-4 py-2 font-medium">Date</th>
                    <th className="px-4 py-2 font-medium">Outlet</th>
                    <th className="px-4 py-2 font-medium">What</th>
                    <th className="px-4 py-2 font-medium">Order</th>
                    <th className="px-4 py-2 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {recent.map((e) => (
                    <tr key={e.id}>
                      <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">{date.format(e.createdAt)}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap">{e.outlet.name}</td>
                      <td className="px-4 py-2.5">
                        {LEDGER_KIND_LABELS[e.kind] ?? e.kind}
                        {e.note && <span className="block text-xs text-muted-foreground">{e.note}</span>}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs whitespace-nowrap">{e.delivery?.order.orderNumber ?? "—"}</td>
                      <td className={`${num} whitespace-nowrap ${e.amount < 0 ? "text-muted-foreground" : "font-medium text-pn-green-700"}`}>
                        {e.amount < 0 ? "−" : "+"}
                        {rupees(Math.abs(e.amount))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}
    </>
  );
}
