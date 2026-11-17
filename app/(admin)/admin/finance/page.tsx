export const dynamic = "force-dynamic";

import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { can, requirePermissionOrRedirect } from "@/lib/auth-guard";
import { walletSummary } from "@/lib/settlement";
import { byOutlet, reportLines, reportRange } from "@/lib/finance-report";
import { DEFAULT_COMMISSION_PERCENT, LEDGER_KIND_LABELS, WITHDRAWAL_METHODS } from "@/lib/constants";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { AdjustForm, CommissionInput, PayWithdrawalForm } from "@/components/admin/finance-forms";

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });

/**
 * Money with partner outlets (plan §8, §9.2): where each partner's balance
 * stands and how it's paid, corrections, commission by category, and what
 * was delivered in a date range — with the lines as CSV.
 */
export default async function FinancePage(props: PageProps<"/admin/finance">) {
  await requirePermissionOrRedirect("finance", "read");
  const canEdit = await can("finance", "update");
  const params = (await props.searchParams) ?? {};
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
    prisma.outletLedgerEntry.findMany({
      include: { outlet: { select: { name: true } }, delivery: { select: { order: { select: { orderNumber: true } } } } },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    reportLines(range.start, range.end, filters),
    prisma.outlet.findMany({ where: { status: { not: "APPLIED" } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.market.findMany({ select: { slug: true, name: true }, orderBy: { sortOrder: "asc" } }),
    prisma.withdrawalRequest.findMany({
      where: { status: "REQUESTED" },
      include: { outlet: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.withdrawalRequest.findMany({
      where: { status: { in: ["PAID", "REJECTED"] } },
      include: { outlet: { select: { name: true } } },
      orderBy: { decidedAt: "desc" },
      take: 20,
    }),
  ]);
  const summaries = new Map(await Promise.all(partners.map(async (p) => [p.id, await walletSummary(p.id)] as const)));
  // Requests can come from an outlet that is no longer listed above (closed).
  for (const r of openRequests) {
    if (!summaries.has(r.outlet.id)) summaries.set(r.outlet.id, await walletSummary(r.outlet.id));
  }
  const report = byOutlet(lines);
  const csv = `/api/admin/finance/export?${new URLSearchParams({ from: range.from, to: range.to, ...filters })}`;
  const select = "h-8 rounded-md border bg-transparent px-2 text-sm";

  return (
    <>
      <PageHeader
        title="Finance"
        description="Every online payment comes to Peace Nursery. Each partner has a wallet: delivered orders add their share (after commission, taxes and fees), cash their riders kept comes off, and earnings become withdrawable once the return window closes. Partners ask to be paid; you pay them offline and record it here."
      />

      <Panel
        title={`Withdrawal requests${openRequests.length ? ` (${openRequests.length})` : ""}`}
        description="Partners ask to be paid from their wallet. Pay them outside the app (cash, bank transfer or UPI to the details they gave), then record it: that takes the amount off their wallet and is kept in the audit log."
        bodyClassName="p-0"
      >
        {openRequests.length === 0 ? (
          <EmptyRow message="No one is waiting to be paid" />
        ) : (
          <ul className="divide-y text-sm">
            {openRequests.map((r) => {
              const w = summaries.get(r.outlet.id);
              const short = w && w.available < r.amount;
              return (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 space-y-1">
                    <p>
                      <span className="font-medium">{r.outlet.name}</span> asks for{" "}
                      <span className="font-semibold">{rupees(r.amount)}</span>
                      <span className="text-muted-foreground"> · {date.format(r.createdAt)}</span>
                    </p>
                    <p className="whitespace-pre-wrap text-muted-foreground">Pay to: {r.payoutDetails}</p>
                    {r.note && <p className="text-muted-foreground">Note: {r.note}</p>}
                    {w && (
                      <p className={short ? "text-pn-danger" : "text-xs text-muted-foreground"}>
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
                        <p className="text-xs text-muted-foreground">
                          {p.status.toLowerCase()} · COD {p.codEnabled ? "on" : "off"}
                        </p>
                      </td>
                      <td className={`px-4 py-3 text-right font-medium ${s.available < 0 ? "text-pn-danger" : ""}`}>
                        {s.available < 0 ? `owes ${rupees(-s.available)}` : rupees(s.available)}
                      </td>
                      <td className="px-4 py-3 text-right">{rupees(s.pending)}</td>
                      <td className="px-4 py-3 text-right">{s.requested ? rupees(s.requested) : "—"}</td>
                      <td className={`px-4 py-3 text-right ${s.balance < 0 ? "text-pn-danger" : ""}`}>
                        {s.balance < 0 ? `owes ${rupees(-s.balance)}` : rupees(s.balance)}
                      </td>
                      <td className="px-4 py-3">{canEdit && <div className="flex justify-end"><AdjustForm outletId={p.id} /></div>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {decided.length > 0 && (
        <Panel title="Paid and rejected withdrawals" bodyClassName="p-0">
          <ul className="divide-y text-sm">
            {decided.map((r) => (
              <li key={r.id} className="flex flex-wrap justify-between gap-3 px-4 py-2">
                <span>
                  {r.decidedAt ? date.format(r.decidedAt) : ""} · {r.outlet.name} ·{" "}
                  {r.status === "PAID"
                    ? `paid by ${WITHDRAWAL_METHODS[r.method as keyof typeof WITHDRAWAL_METHODS] ?? r.method} · ref ${r.reference}`
                    : `rejected · ${r.adminNote}`}
                  {r.status === "PAID" && r.adminNote && <span className="text-muted-foreground"> · {r.adminNote}</span>}
                </span>
                <span className={r.status === "PAID" ? "font-medium" : "text-muted-foreground line-through"}>{rupees(r.amount)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel
        title="Delivered in a date range"
        description={`${range.from} to ${range.to}, by outlet. Sales are what customers paid; supply and commission are frozen when a partner delivers.`}
        actions={
          <form className="flex flex-wrap items-center gap-2">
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
            <Button type="submit" size="sm" variant="outline">
              Show
            </Button>
            <Link className="text-sm text-primary underline" href={csv}>
              CSV of every line
            </Link>
          </form>
        }
        bodyClassName="p-0"
      >
        {report.length === 0 ? (
          <EmptyRow message="Nothing delivered in this range" />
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
                    <td className="px-4 py-2">
                      {r.outlet} <span className="text-xs text-muted-foreground">{r.type === "OWN" ? "own" : "partner"}</span>
                    </td>
                    <td className="px-4 py-2 text-right">{rupees(r.sales)}</td>
                    <td className="px-4 py-2 text-right">{rupees(r.fees)}</td>
                    <td className="px-4 py-2 text-right">{rupees(r.supply)}</td>
                    <td className="px-4 py-2 text-right">{rupees(r.commission)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel
        title="Commission on outlet products"
        description={`Per platform category. Blank uses the default, ${DEFAULT_COMMISSION_PERCENT}%. Applies to deliveries from now on.`}
        bodyClassName="p-0"
      >
        <ul className="divide-y text-sm">
          {categories.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-2">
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

      <Panel title="Latest ledger entries" bodyClassName="p-0">
        {recent.length === 0 ? (
          <EmptyRow message="No money has moved yet" />
        ) : (
          <ul className="divide-y text-sm">
            {recent.map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-3 px-4 py-2">
                <span>
                  {date.format(e.createdAt)} · {e.outlet.name} · {LEDGER_KIND_LABELS[e.kind] ?? e.kind}
                  {e.delivery && <span className="text-muted-foreground"> · {e.delivery.order.orderNumber}</span>}
                  {e.note && <span className="text-muted-foreground"> · {e.note}</span>}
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
