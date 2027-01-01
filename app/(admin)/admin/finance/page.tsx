export const dynamic = "force-dynamic";

import Link from "next/link";
import { EntityPeek } from "@/components/shared/entity-peek";
import { Ledger } from "@/components/shared/ledger";
import { actorNames } from "@/lib/admin/activity";
import { DetailTabs, dateTime, timeAgo } from "@/components/admin/detail-blocks";
import { prisma } from "@/lib/prisma";
import { can, requirePermissionOrRedirect } from "@/lib/auth-guard";
import { walletSummary } from "@/lib/settlement";
import { pageSlice } from "@/lib/validation";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { byOutlet, deliveredLines, reportLines, reportRange } from "@/lib/finance-report";
import { moneySplit } from "@/lib/ops-metrics";
import { soldByShop, sumOf } from "@/lib/shop-sales";
import {
  ADMIN_ITEMS_PER_PAGE,
  DEFAULT_COMMISSION_PERCENT,
  OPEN_WITHDRAWALS,
  WITHDRAWAL_METHODS,
} from "@/lib/constants";
import { EmptyRow, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { AdjustForm, CategoryCommissionSheet, WithdrawalSheet } from "@/components/admin/finance-forms";

// Paise in, rupees out: two decimals only when there are any.
const rupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", paise % 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {})}`;
const whole = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });

const TABS = [
  { value: "payouts", label: "Withdrawals and balances" },
  { value: "report", label: "Sales report" },
  { value: "commission", label: "Commission" },
  { value: "ledger", label: "Ledger" },
] as const;
type Tab = (typeof TABS)[number]["value"];

const num = "px-4 py-2.5 text-right tabular-nums";
const select = "h-11 rounded-xl border border-input bg-transparent px-3 text-sm md:h-10";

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
  const decidedAt = pageSlice(params.paidPage, ADMIN_ITEMS_PER_PAGE);
  const [partners, categories, lines, outlets, markets, openRequests, decided, decidedTotal] = await Promise.all([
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
    tab === "report" ? reportLines(range.start, range.end, filters) : [],
    tab === "report"
      ? prisma.outlet.findMany({ where: { status: { not: "APPLIED" } }, select: { id: true, name: true }, orderBy: { name: "asc" } })
      : [],
    tab === "report" ? prisma.market.findMany({ select: { slug: true, name: true }, orderBy: { sortOrder: "asc" } }) : [],
    prisma.withdrawalRequest.findMany({
      where: { status: { in: OPEN_WITHDRAWALS } },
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
  const month = reportRange();
  const [sold, partnerLines] = await Promise.all([soldByShop(month.start, month.end), deliveredLines(month.start, month.end)]);
  const summaries = new Map(await Promise.all(partners.map(async (p) => [p.id, await walletSummary(p.id)] as const)));
  // Requests can come from an outlet that is no longer listed above (closed).
  for (const r of openRequests) {
    if (!summaries.has(r.outlet.id)) summaries.set(r.outlet.id, await walletSummary(r.outlet.id));
  }

  const wallets = partners.map((p) => summaries.get(p.id)!);
  const asked = openRequests.reduce((t, r) => t + r.amount, 0);
  const held = wallets.reduce((t, w) => t + w.pending, 0);
  const owed = wallets.reduce((t, w) => t + Math.max(0, w.balance), 0);
  const kept = moneySplit(partnerLines.filter((l) => l.outletType === "PARTNER")).contribution;

  const report = byOutlet(lines);
  const total = report.reduce(
    (t, r) => ({ sales: t.sales + r.sales, fees: t.fees + r.fees, supply: t.supply + r.supply, commission: t.commission + r.commission }),
    { sales: 0, fees: 0, supply: 0, commission: 0 }
  );
  const csv = `/api/admin/finance/export?${new URLSearchParams({ from: range.from, to: range.to, ...filters })}`;

  const askers = await actorNames(openRequests.flatMap((r) => [r.requestedBy, r.approvedBy]));

  return (
    <>
      <PageHeader
        title="Money"
        description="The last 30 days, and what you owe partner shops now."
      />

      <div className="grid gap-3 md:grid-cols-[1.3fr_1fr_1fr]">
        <StatTile tone="hero" label="Your own shops sold" value={whole(sumOf(sold.filter((s) => s.own)))} hint="No commission, no payout. It's already yours." />
        <StatTile label="Partner shops sold" value={whole(sumOf(sold.filter((s) => !s.own)))} hint={`You keep ${whole(kept / 100)} of what was delivered`} />
        <StatTile
          tone="gold"
          label="You owe partners"
          value={rupees(owed)}
          hint={asked ? `${rupees(asked)} asked for, ${rupees(held)} on hold until the return window closes` : `${rupees(held)} on hold until the return window closes`}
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
            title="Waiting for you to pay"
            description="You pay outside the app, by cash, bank transfer or UPI, then record it here."
            bodyClassName="p-0"
          >
            {openRequests.length === 0 ? (
              <EmptyRow message="No one is waiting to be paid" />
            ) : (
              <ul className="divide-y divide-pn-neutral-200 border-t border-pn-neutral-200 text-sm">
                {openRequests.map((r) => {
                  const w = summaries.get(r.outlet.id)!;
                  return (
                    <li key={r.id} className="flex items-center justify-between gap-4 px-5 py-4">
                      <div className="min-w-0">
                        <p className="text-lg leading-tight font-bold tabular-nums">{rupees(r.amount)}</p>
                        <p className="mt-1">
                          <EntityPeek kind="outlet" id={r.outlet.id} href={`/admin/outlets/${r.outlet.id}`}>
                            {r.outlet.name}
                          </EntityPeek>
                          <span className="text-pn-neutral-650"> · asked {timeAgo(r.createdAt)}</span>
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-2 sm:flex-row sm:items-center sm:gap-4">
                        {w.available < r.amount ? (
                          <StatusPill status="SHORT" tone="danger" label="Not enough in wallet" />
                        ) : (
                          <StatusPill status={r.status} label={r.status === "APPROVED" ? "Approved, to pay" : "Needs approval"} />
                        )}
                        {canEdit && (
                          <WithdrawalSheet
                            request={{
                              id: r.id,
                              shop: r.outlet.name,
                              amount: r.amount,
                              status: r.status,
                              askedOn: dateTime(r.createdAt),
                              askedBy: askers(r.requestedBy),
                              approvedNote: r.approvedAt ? `${askers(r.approvedBy)} approved it on ${dateTime(r.approvedAt)}. It's waiting for the money to be sent.` : null,
                              payoutDetails: r.payoutDetails,
                              note: r.note,
                              available: w.available,
                            }}
                          />
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel title="Shop balances" description="What we owe each partner shop. Our own shops have no wallet." bodyClassName="p-0">
            {partners.length === 0 ? (
              <EmptyRow message="No partner shops yet" />
            ) : (
              <ul className="divide-y divide-pn-neutral-200 border-t border-pn-neutral-200 text-sm">
                {partners.map((p) => {
                  const s = summaries.get(p.id)!;
                  return (
                    <li key={p.id} className="grid gap-x-6 gap-y-3 px-5 py-4 md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-center">
                      <div className="min-w-0">
                        <EntityPeek kind="outlet" id={p.id} href={`/admin/outlets/${p.id}`} className="font-semibold hover:underline">
                          {p.name}
                        </EntityPeek>
                        <p className="mt-0.5 text-[0.8125rem] text-pn-neutral-650">
                          {p.status !== "ACTIVE" && `${p.status === "SUSPENDED" ? "Suspended" : "Not approved yet"} · `}
                          Cash on delivery {p.codEnabled ? "on" : "off"}
                        </p>
                      </div>
                      <dl className="grid grid-cols-3 gap-4 md:w-[26rem] md:text-right">
                        {(
                          [
                            ["Balance", s.balance],
                            ["Can withdraw", s.withdrawable],
                            ["On hold", s.pending],
                          ] as const
                        ).map(([label, value]) => (
                          <div key={label}>
                            <dt className="text-xs text-pn-neutral-650">{label}</dt>
                            <dd className={`mt-0.5 font-semibold tabular-nums ${value < 0 ? "text-pn-danger-ink" : ""}`}>
                              {value < 0 ? `Owes ${rupees(-value)}` : rupees(value)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                      <div className="flex gap-2 md:justify-end">
                        <Button variant="ghost" asChild className="h-11 md:h-9">
                          <Link href={`/admin/finance?tab=ledger&outlet=${p.id}`} aria-label={`${p.name}'s ledger`}>
                            Ledger
                          </Link>
                        </Button>
                        {canEdit && <AdjustForm outletId={p.id} outletName={p.name} balance={s.balance} />}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          {decidedTotal > 0 && (
            <Panel title="Paid and declined" description="Newest first." bodyClassName="p-0">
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
                        : `declined · ${r.adminNote}`}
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
          description={`${range.from} to ${range.to}, by shop. Sales are what customers paid; supply and commission are frozen when a partner delivers.`}
          bodyClassName="p-0"
        >
          <form className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3">
            <input type="hidden" name="tab" value="report" />
            <Input type="date" name="from" defaultValue={range.from} aria-label="From" className="h-11 w-40 md:h-10" />
            <Input type="date" name="to" defaultValue={range.to} aria-label="To" className="h-11 w-40 md:h-10" />
            <select name="outlet" defaultValue={filters.outlet} aria-label="Shop" className={select}>
              <option value="">All shops</option>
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
                    <th className="px-4 py-2 font-medium">Shop</th>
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
          description={`Each product can have its own terms (percent, flat ₹, min and max), agreed on Approvals or set on the product page. These rates apply to shop products without their own terms: a subcategory left blank uses its parent's, and blank everywhere is ${DEFAULT_COMMISSION_PERCENT}%. Orders keep the terms they were placed under.`}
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
                <span className="flex items-center gap-4">
                  <span className="tabular-nums">
                    {c.commissionRate === null ? <span className="text-pn-neutral-650">{c.inherited}% (default)</span> : `${Number(c.commissionRate)}%`}
                  </span>
                  {canEdit && (
                    <CategoryCommissionSheet
                      categoryId={c.id}
                      name={c.name}
                      percent={c.commissionRate === null ? null : Number(c.commissionRate)}
                      fallback={c.inherited}
                    />
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {tab === "ledger" && (
        <Ledger
          viewer="finance"
          outletId={filters.outlet || undefined}
          shops={partners}
          pathname="/admin/finance"
          searchParams={params}
          csv={`/api/ledger${filters.outlet ? `?outlet=${encodeURIComponent(filters.outlet)}` : ""}`}
        />
      )}
    </>
  );
}
