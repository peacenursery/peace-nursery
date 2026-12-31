import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, ChevronDown, Download, MessageSquareWarning, Scale, ShoppingBag, type LucideIcon } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { ledgerPage, LEDGER_TYPES, type LedgerGroup, type LedgerType } from "@/lib/settlement";
import { ledgerRange } from "@/lib/finance-report";
import { pageSlice } from "@/lib/validation";
import { formatDate, cn } from "@/lib/utils";
import { formatINR } from "@/lib/commerce/money";
import { LEDGER_KIND_EXPLAINED, LEDGER_KIND_LABELS, LEDGER_LINE_ORDER } from "@/lib/constants";
import { AdminPagination, FilterTabs } from "@/components/admin/admin-pagination";
import { EmptyRow, Panel } from "@/components/admin/page-header";
import { EntityPeek } from "@/components/shared/entity-peek";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Search = Record<string, string | string[] | undefined>;
const PER_PAGE = 25;

const signed = (paise: number) => `${paise < 0 ? "−" : "+"}${formatINR(Math.abs(paise))}`;
const owed = (paise: number) => (paise < 0 ? `−${formatINR(-paise)}` : formatINR(paise));
const pct = (part: number, of: number) => `${Number(((Math.abs(part) / of) * 100).toFixed(2))}%`;
/** Deductions charged at a rate: what the rate is a share of. */
const RATE_BASE: Record<string, "SALE" | "COMMISSION"> = { COMMISSION: "SALE", TCS: "SALE", TDS: "SALE", COMMISSION_GST: "COMMISSION" };

/** The labels speak to the shop ("your coupon"); finance reads the same lines about it. */
const FINANCE_LABELS: Record<string, string> = {
  SALE: "Shop's own products sold",
  SUPPLY: "Our products they supplied",
  SHOP_COUPON: "Shop's coupon",
  PLATFORM_DISCOUNT: "Discount we paid",
  COD_CASH: "Cash their delivery person kept",
  WITHDRAWAL: "Paid to the shop",
  TRANSFER: "Paid to their bank",
};

const ICONS: Record<string, { icon: LucideIcon; chip: string }> = {
  ORDER: { icon: ShoppingBag, chip: "bg-pn-sage-100 text-pn-green-700" },
  WITHDRAWAL: { icon: ArrowUpRight, chip: "bg-pn-info-tint text-pn-info-ink" },
  ADJUSTMENT: { icon: Scale, chip: "bg-pn-gold-100 text-pn-gold-700" },
  RECOVERY: { icon: MessageSquareWarning, chip: "bg-pn-warning-tint text-pn-warning-ink" },
  OTHER: { icon: ArrowDownLeft, chip: "bg-pn-neutral-200 text-pn-neutral-700" },
};

/**
 * A wallet's ledger, the same for the shop and for finance: what happened,
 * how much it moved, and the balance after it. A delivered order opens to
 * show every rupee; nothing here can be edited, a mistake is corrected with
 * a second entry. Filters live in the URL, and the CSV follows them.
 */
export async function Ledger({
  viewer,
  outletId,
  shops,
  pathname,
  searchParams,
  csv,
  title = "Ledger",
}: {
  viewer: "shop" | "finance";
  /** One shop's ledger; without it, every partner's. */
  outletId?: string;
  /** Finance only: the shops to choose between. */
  shops?: { id: string; name: string }[];
  pathname: string;
  searchParams: Search;
  /** The CSV route, with its own params already on it. */
  csv: string;
  title?: string;
}) {
  const type = typeof searchParams.type === "string" && searchParams.type in LEDGER_TYPES ? (searchParams.type as LedgerType) : undefined;
  const range = ledgerRange(searchParams.from, searchParams.to);
  const at = pageSlice(searchParams.page, PER_PAGE);
  const ledger = await ledgerPage({ outletId, type, start: range.start, end: range.end, skip: at.skip, take: at.take });
  const finance = viewer === "finance";

  const actorIds = [...new Set(ledger.groups.flatMap((g) => g.entries.map((e) => e.createdBy)).filter((v): v is string => !!v))];
  const people =
    finance && actorIds.length
      ? new Map((await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true, email: true } })).map((u) => [u.id, u.name ?? u.email ?? "Staff"]))
      : new Map<string, string>();

  const filters = new URLSearchParams();
  if (type) filters.set("type", type);
  if (range.from) filters.set("from", range.from);
  if (range.to) filters.set("to", range.to);
  const filtered = !!(type || range.from || range.to);
  const reset = { pathname, query: finance ? { tab: "ledger", ...(outletId ? { outlet: outletId } : {}) } : {} };

  return (
    <Panel
      title={title}
      description="Newest first, one row for each order, payment or correction. Open an order to see where every rupee went."
      actions={
        ledger.total > 0 && (
          <Button variant="outline" asChild className="h-11 md:h-9">
            {/* A download, not a page: a plain link. */}
            <a href={`${csv}${csv.includes("?") ? "&" : "?"}${filters}`} download>
              <Download data-icon="inline-start" aria-hidden />
              Download CSV
            </a>
          </Button>
        )
      }
      bodyClassName="p-0"
    >
      <div className="space-y-4 border-y border-pn-neutral-200 px-5 py-4">
        <FilterTabs
          param="type"
          label="Kind of entry"
          options={Object.entries(LEDGER_TYPES).map(([value, label]) => ({ value, label }))}
          active={type}
          pathname={pathname}
          searchParams={searchParams}
        />
        <form className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
          {finance && <input type="hidden" name="tab" value="ledger" />}
          {type && <input type="hidden" name="type" value={type} />}
          {shops && (
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="ledger-shop">Shop</Label>
              <select
                id="ledger-shop"
                name="outlet"
                defaultValue={outletId ?? ""}
                className="h-11 w-full rounded-xl border border-input bg-pn-ivory px-3 text-sm sm:w-56 md:h-9"
              >
                <option value="">All partner shops</option>
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="ledger-from">From</Label>
            <Input id="ledger-from" type="date" name="from" defaultValue={range.from} className="h-11 md:h-9" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ledger-to">To</Label>
            <Input id="ledger-to" type="date" name="to" defaultValue={range.to} className="h-11 md:h-9" />
          </div>
          <Button type="submit" variant="outline" className="h-11 md:h-9">
            Show
          </Button>
          {filtered && (
            <Button variant="ghost" asChild className="h-11 md:h-9">
              <Link href={reset}>Clear</Link>
            </Button>
          )}
        </form>
        {ledger.total > 0 && (
          <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            {(
              [
                ["Added", ledger.moneyIn],
                ["Taken off", ledger.moneyOut],
                ["Net", ledger.moneyIn + ledger.moneyOut],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="flex gap-1.5">
                <dt className="text-pn-neutral-650">{label}</dt>
                <dd className="font-semibold tabular-nums">{value === 0 ? "₹0" : signed(value)}</dd>
              </div>
            ))}
            <div className="text-pn-neutral-650">{filtered ? "for these filters" : "all time"}</div>
          </dl>
        )}
      </div>

      {ledger.groups.length === 0 ? (
        <EmptyRow
          message={filtered ? "Nothing matches these filters" : "No money has moved yet"}
          hint={filtered ? "Widen the dates or choose All." : "The first delivered order shows up here."}
        />
      ) : (
        <>
          <div aria-hidden className={cn(GRID, "hidden px-5 py-2 text-xs font-medium text-pn-neutral-650 md:grid")}>
            <span>What happened</span>
            <span className="text-right">Amount</span>
            <span className="text-right">Balance after</span>
            <span />
          </div>
          <ul className="divide-y divide-pn-neutral-200 border-t border-pn-neutral-200 text-sm">
            {ledger.groups.map((g) => (
              <Row key={g.key} g={g} finance={finance} showShop={finance && !outletId} people={people} />
            ))}
          </ul>
        </>
      )}
      <AdminPagination
        page={at.page}
        totalPages={at.pages(ledger.total)}
        total={ledger.total}
        pathname={pathname}
        searchParams={searchParams}
        noun={["entry", "entries"]}
      />
    </Panel>
  );
}

const GRID = "grid grid-cols-[1fr_auto_1.25rem] items-center gap-x-4 md:grid-cols-[1fr_8rem_8rem_1.25rem]";

function Row({ g, finance, showShop, people }: { g: LedgerGroup; finance: boolean; showShop: boolean; people: Map<string, string> }) {
  const net = g.entries.reduce((s, e) => s + e.amount, 0);
  const first = g.entries[g.entries.length - 1];
  const label = (kind: string) => (finance ? FINANCE_LABELS[kind] : undefined) ?? LEDGER_KIND_LABELS[kind] ?? kind;
  const isOrder = !!g.orderNumber;
  const { icon: Icon, chip } = ICONS[isOrder ? "ORDER" : first.kind] ?? ICONS.OTHER;
  const release = g.entries.find((e) => e.releaseAt)?.releaseAt;
  const by = first.createdBy ? people.get(first.createdBy) : null;

  const head = (
    <>
      <span className="flex min-w-0 items-start gap-3">
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", chip)}>
          <Icon className="size-4" aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block font-semibold [overflow-wrap:anywhere] text-pn-charcoal">
            {isOrder ? `Order ${g.orderNumber}` : label(first.kind)}
          </span>
          <span className="block text-[0.8125rem] [overflow-wrap:anywhere] text-pn-neutral-650">
            {formatDate(g.at)}
            {showShop && ` · ${first.outlet.name}`}
            {isOrder
              ? ` · ${g.entries.some((e) => e.kind === "COD_CASH") ? "cash on delivery" : "paid online"}${
                  release ? (release > new Date() ? ` · can be withdrawn from ${formatDate(release)}` : "") : ""
                }`
              : first.note && ` · ${first.note}`}
            {by && ` · by ${by}`}
          </span>
        </span>
      </span>
      <span className="text-right tabular-nums">
        <span className={cn("block font-semibold", net > 0 ? "text-pn-success-ink" : "text-pn-charcoal")}>{net === 0 ? "₹0" : signed(net)}</span>
        <span className="block text-xs text-pn-neutral-650 md:hidden">
          <span className="sr-only">Balance after </span>
          <span aria-hidden>Bal. </span>
          {owed(g.balance)}
        </span>
      </span>
      <span className={cn("hidden text-right tabular-nums md:block", g.balance < 0 ? "text-pn-danger-ink" : "text-pn-neutral-700")}>
        <span className="sr-only">Balance after </span>
        {owed(g.balance)}
      </span>
    </>
  );

  if (!isOrder) {
    return (
      <li className={cn(GRID, "px-5 py-3.5")}>
        {head}
        <span />
      </li>
    );
  }

  const lines = [...g.entries].sort((a, b) => LEDGER_LINE_ORDER.indexOf(a.kind) - LEDGER_LINE_ORDER.indexOf(b.kind));
  const sum = (kind: string) => g.entries.filter((e) => e.kind === kind).reduce((s, e) => s + Math.abs(e.amount), 0);
  // Rates apply to what the customer paid for the shop's products: the sale less its own coupon.
  const coupon = sum("SHOP_COUPON");
  const base = { SALE: sum("SALE") - coupon, COMMISSION: sum("COMMISSION") };
  return (
    <li>
      <details className="group">
        <summary className={cn(GRID, "cursor-pointer list-none px-5 py-3.5 transition-colors hover:bg-pn-sage-50 [&::-webkit-details-marker]:hidden")}>
          {head}
          <ChevronDown className="size-4 text-pn-neutral-650 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
        </summary>
        <ul className="space-y-3 bg-pn-sage-50/60 px-5 py-4 md:pl-17">
          {lines.map((e) => {
            const of = RATE_BASE[e.kind];
            return (
              <li key={e.id} className="flex justify-between gap-6">
                <span className="min-w-0">
                  <span className="font-medium">{label(e.kind)}</span>
                  {of && base[of] > 0 && (
                    <span className="text-pn-neutral-650">
                      {" "}
                      · {pct(e.amount, base[of])} of {of === "COMMISSION" ? "commission" : coupon ? "sale after coupon" : "sale"}
                    </span>
                  )}
                  {e.note && <span className="text-pn-neutral-650"> · {e.note}</span>}
                  {!finance && <span className="block text-xs text-pn-neutral-650">{LEDGER_KIND_EXPLAINED[e.kind]}</span>}
                </span>
                <span className="shrink-0 tabular-nums">{e.kind === "PLATFORM_DISCOUNT" ? "₹0" : signed(e.amount)}</span>
              </li>
            );
          })}
          <li className="flex justify-between gap-6 border-t border-pn-neutral-300 pt-3 font-semibold">
            <span>{finance ? "Added to their wallet" : "Added to your wallet"}</span>
            <span className="tabular-nums">{net === 0 ? "₹0" : signed(net)}</span>
          </li>
          {finance && g.orderId && (
            <li>
              <EntityPeek kind="order" id={g.orderId} href={`/admin/orders/${g.orderId}`}>
                Open order {g.orderNumber}
              </EntityPeek>
            </li>
          )}
        </ul>
      </details>
    </li>
  );
}
