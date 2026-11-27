import Link from "next/link";
import { ArrowRight, Search, SlidersHorizontal } from "lucide-react";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { cn } from "@/lib/utils";
import { pageSlice } from "@/lib/validation";
import { EmptyRow } from "@/components/admin/page-header";
import { AdminPagination, FilterTabs } from "@/components/admin/admin-pagination";
import { DeliveryStatus, DropNumber, DropRow, MoneyBadge, sheet } from "@/components/rider/delivery-bits";
import {
  OPEN_STATUSES,
  PACKING_STATUSES,
  deliveryInclude,
  isOpen,
  isPacking,
  paidBy,
  paise,
  riderScope,
  rupees,
  shortDate,
  type RunDelivery,
  type loadRun,
} from "@/lib/rider-run";

type Search = Record<string, string | string[] | undefined>;

/** Each tab is a set of statuses; "" (the default) is everything still open. */
const VIEWS: Record<string, { label: string; statuses: string[] }> = {
  "": { label: "Open", statuses: OPEN_STATUSES },
  pickup: { label: "To pick up", statuses: ["READY"] },
  onway: { label: "On the way", statuses: ["OUT_FOR_DELIVERY"] },
  packing: { label: "Being packed", statuses: PACKING_STATUSES },
  failed: { label: "Bring back", statuses: ["DELIVERY_FAILED"] },
  done: { label: "Delivered", statuses: ["DELIVERED"] },
  every: { label: "All", statuses: [] },
};

const SORTS: Record<string, { label: string; orderBy: Prisma.DeliveryOrderByWithRelationInput[] }> = {
  "": { label: "Stop order / newest", orderBy: [{ deliveredAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }] },
  old: { label: "Oldest first", orderBy: [{ createdAt: "asc" }] },
  high: { label: "Total: high to low", orderBy: [{ order: { total: "desc" } }] },
  low: { label: "Total: low to high", orderBy: [{ order: { total: "asc" } }] },
};

const str = (v: string | string[] | undefined, max = 60) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const rupeesParam = (v: string | string[] | undefined) => {
  const n = Number(str(v, 9));
  return str(v) && Number.isFinite(n) && n >= 0 ? n : undefined;
};

const field =
  "h-11 w-full rounded-xl bg-pn-ivory px-3 text-sm ring-1 ring-pn-neutral-300 outline-none focus:ring-2 focus:ring-pn-green-700";

/**
 * Every delivery assigned to this person, as a table on a desk and a list on
 * a phone: stage tabs, search (order ID, customer, phone, address, PIN),
 * location, payment, price range and sort, paged. The customer's address and
 * phone are never shown or searchable while the nursery is still packing.
 */
export async function DeliveriesTable({
  riderId,
  search,
  pathname,
  run,
}: {
  riderId: string;
  search: Search;
  pathname: string;
  run: Awaited<ReturnType<typeof loadRun>>;
}) {
  const viewKey = typeof search.view === "string" && search.view in VIEWS ? search.view : "";
  const view = VIEWS[viewKey];
  const q = str(search.q);
  const city = str(search.city);
  const pay = search.pay === "cod" || search.pay === "prepaid" ? search.pay : "";
  const min = rupeesParam(search.min);
  const max = rupeesParam(search.max);
  const sortKey = typeof search.sort === "string" && search.sort in SORTS ? search.sort : "";
  const at = pageSlice(search.page, 15);
  const packed = { status: { notIn: PACKING_STATUSES } };

  const where: Prisma.DeliveryWhereInput = {
    AND: [
      riderScope(riderId),
      view.statuses.length ? { status: { in: view.statuses } } : {},
      q
        ? {
            OR: [
              { order: { orderNumber: { contains: q, mode: "insensitive" } } },
              {
                ...packed,
                order: {
                  address: {
                    OR: [
                      { name: { contains: q, mode: "insensitive" } },
                      { addressLine1: { contains: q, mode: "insensitive" } },
                      { landmark: { contains: q, mode: "insensitive" } },
                      { pincode: { contains: q } },
                      ...(q.replace(/\D/g, "").length >= 4 ? [{ phone: { contains: q.replace(/\D/g, "").slice(-10) } }] : []),
                    ],
                  },
                },
              },
            ],
          }
        : {},
      city ? { ...packed, order: { address: { city: { equals: city, mode: "insensitive" } } } } : {},
      pay === "cod" ? { order: { payments: { some: { method: "COD" } } } } : {},
      pay === "prepaid" ? { order: { payments: { none: { method: "COD" } } } } : {},
      min !== undefined || max !== undefined ? { order: { total: { gte: min, lte: max } } } : {},
    ],
  };

  // Open work in its default order is shown by stop number (1, 2, 3… like
  // Today and the map), so it's sorted here; everything else pages in the database.
  const byStop = !sortKey && view.statuses.length > 0 && view.statuses.every((st) => OPEN_STATUSES.includes(st));
  const [found, total, counts, cities] = await Promise.all([
    prisma.delivery.findMany({
      where,
      include: deliveryInclude,
      orderBy: byStop ? { createdAt: "asc" } : SORTS[sortKey].orderBy,
      ...(byStop ? {} : { skip: at.skip, take: at.take }),
    }),
    prisma.delivery.count({ where }),
    prisma.delivery.groupBy({ by: ["status"], where: riderScope(riderId), _count: true }),
    prisma.address.findMany({
      where: { orders: { some: { deliveries: { some: { AND: [riderScope(riderId), packed] } } } } },
      select: { city: true },
      distinct: ["city"],
      orderBy: { city: "asc" },
    }),
  ]);
  const rows = byStop
    ? found.sort((a, b) => (run.numberOf.get(a.id) ?? 999) - (run.numberOf.get(b.id) ?? 999)).slice(at.skip, at.skip + at.take)
    : found;
  const byStatus = Object.fromEntries(counts.map((c) => [c.status, c._count]));
  const tally = (statuses: string[]) =>
    statuses.length ? statuses.reduce((s, st) => s + (byStatus[st] ?? 0), 0) : counts.reduce((s, c) => s + c._count, 0);
  const filters = [city, pay, min, max, sortKey].filter((v) => v !== "" && v !== undefined).length;

  const money = (d: RunDelivery) => {
    if (isOpen(d.status)) return <MoneyBadge cod={run.due.get(d.id) ?? 0} paidBy={paidBy(d)} className="px-2.5 py-1 text-xs" />;
    if (d.cashCollection)
      return (
        <span className="text-sm font-medium whitespace-nowrap tabular-nums">
          {rupees(paise(d.cashCollection.amount))} {d.cashCollection.mode === "UPI" ? "UPI" : "cash"}
        </span>
      );
    return <span className="text-sm text-pn-neutral-650">Prepaid</span>;
  };
  const shown = (d: RunDelivery) => !isPacking(d.status) && d.order.address;
  const when = (d: RunDelivery) => shortDate(d.deliveredAt ?? d.createdAt);

  return (
    <div className="space-y-3">
      <form action={pathname} className="space-y-3">
        {viewKey && <input type="hidden" name="view" value={viewKey} />}
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-pn-neutral-650" aria-hidden />
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Order ID, customer, phone, address or PIN"
            aria-label="Search deliveries"
            className="h-12 w-full rounded-xl bg-pn-ivory pr-4 pl-10 text-base ring-1 ring-pn-neutral-300 outline-none placeholder:text-pn-neutral-650 focus:ring-2 focus:ring-pn-green-700 md:h-11 md:text-sm"
          />
        </div>
        <details className="group" open={filters > 0}>
          <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-xl px-3 text-sm font-medium ring-1 ring-pn-neutral-300 hover:bg-pn-sage-50 [&::-webkit-details-marker]:hidden">
            <SlidersHorizontal className="size-4" aria-hidden />
            Filters{filters > 0 ? ` · ${filters}` : ""}
          </summary>
          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-6">
            <label className="space-y-1 text-xs font-medium text-pn-neutral-650 md:col-span-2">
              Location
              <select name="city" defaultValue={city} className={field}>
                <option value="">Any city</option>
                {cities.map((c) => (
                  <option key={c.city} value={c.city}>
                    {c.city}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-pn-neutral-650">
              Payment
              <select name="pay" defaultValue={pay} className={field}>
                <option value="">Any</option>
                <option value="cod">Cash on delivery</option>
                <option value="prepaid">Prepaid</option>
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium text-pn-neutral-650">
              Min ₹
              <input type="number" name="min" min={0} inputMode="numeric" defaultValue={min ?? ""} className={field} />
            </label>
            <label className="space-y-1 text-xs font-medium text-pn-neutral-650">
              Max ₹
              <input type="number" name="max" min={0} inputMode="numeric" defaultValue={max ?? ""} className={field} />
            </label>
            <label className="space-y-1 text-xs font-medium text-pn-neutral-650">
              Sort
              <select name="sort" defaultValue={sortKey} className={field}>
                {Object.entries(SORTS).map(([k, s]) => (
                  <option key={k} value={k}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="col-span-2 flex gap-2 md:col-span-6">
              <button
                type="submit"
                className="inline-flex min-h-11 items-center rounded-xl bg-pn-green-700 px-5 text-sm font-semibold text-pn-neutral-0 hover:bg-pn-green-800"
              >
                Apply
              </button>
              {(filters > 0 || q) && (
                <Link
                  href={viewKey ? `${pathname}?view=${viewKey}` : pathname}
                  className="inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-medium ring-1 ring-pn-neutral-300 hover:bg-pn-sage-50"
                >
                  Clear
                </Link>
              )}
            </div>
          </div>
        </details>
      </form>

      {/* Scrolls sideways on a phone rather than wrapping into three rows. */}
      <div className="-mx-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 [&_a]:shrink-0 [&_nav]:flex-nowrap">
        <FilterTabs
          param="view"
          label="Delivery stage"
          allLabel={`Open · ${tally(OPEN_STATUSES)}`}
          active={viewKey}
          pathname={pathname}
          searchParams={search}
          options={Object.entries(VIEWS)
            .filter(([k]) => k)
            .map(([value, v]) => ({ value, label: v.label, count: tally(v.statuses) }))}
        />
      </div>

      <section className={sheet} aria-label="Deliveries">
        {rows.length === 0 ? (
          <EmptyRow message={q || filters ? "Nothing matches these filters." : viewKey === "done" ? "Nothing delivered yet." : "Nothing here right now."} />
        ) : (
          <>
            {/* Phone: a list of tappable rows. */}
            <ul className="divide-y divide-pn-neutral-200 md:hidden">
              {rows.map((d) => (
                <DropRow
                  key={d.id}
                  id={d.id}
                  n={run.numberOf.get(d.id)}
                  muted={isPacking(d.status)}
                  orderNumber={d.order.orderNumber}
                  line={`${shown(d) ? `${d.order.address!.name} · ${d.order.address!.city}` : (d.outlet?.name ?? "Nursery")} · ${when(d)}`}
                  right={
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className="text-sm font-semibold tabular-nums">{rupees(paise(d.order.total))}</span>
                      {money(d)}
                    </span>
                  }
                />
              ))}
            </ul>

            {/* Desk: a table. */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead className="bg-pn-cream text-left text-xs text-pn-neutral-650">
                  <tr>
                    <th className="px-4 py-3 font-medium">Order ID</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Customer &amp; address</th>
                    <th className="px-4 py-3 font-medium">Location</th>
                    <th className="px-4 py-3 text-right font-medium">Total</th>
                    <th className="px-4 py-3 font-medium">Payment</th>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3">
                      <span className="sr-only">Open</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pn-neutral-200">
                  {rows.map((d) => {
                    const a = shown(d) ? d.order.address : null;
                    return (
                      <tr key={d.id} className="transition-colors hover:bg-pn-sage-50">
                        <td className="px-4 py-3 font-semibold whitespace-nowrap">
                          <span className="flex items-center gap-2.5">
                            {run.numberOf.get(d.id) && <DropNumber n={run.numberOf.get(d.id)!} muted={isPacking(d.status)} small />}
                            <Link href={`/rider/deliveries/${d.id}`} className="hover:underline">
                              {d.order.orderNumber}
                            </Link>
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <DeliveryStatus status={d.status} />
                        </td>
                        <td className={cn("max-w-60 px-4 py-3", !isOpen(d.status) && "text-pn-neutral-650")}>
                          {a ? (
                            <>
                              <span className="block truncate font-medium text-foreground">{a.name}</span>
                              <span className="block truncate text-xs text-pn-neutral-650">
                                {a.addressLine1}
                                {a.landmark ? ` (near ${a.landmark})` : ""}
                              </span>
                            </>
                          ) : (
                            <span className="text-pn-neutral-650">Shown once packed</span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">{a ? `${a.city} ${a.pincode}` : (d.outlet?.city ?? "—")}</td>
                        <td className="px-4 py-3 text-right font-medium tabular-nums">{rupees(paise(d.order.total))}</td>
                        <td className="px-4 py-3">{money(d)}</td>
                        <td className="px-4 py-3 whitespace-nowrap text-pn-neutral-650">{when(d)}</td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            href={`/rider/deliveries/${d.id}`}
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 font-medium text-pn-green-700 ring-1 ring-pn-neutral-300 hover:bg-pn-sage-100"
                          >
                            View
                            <ArrowRight className="size-3.5" aria-hidden />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
        <AdminPagination
          page={at.page}
          totalPages={at.pages(total)}
          total={total}
          pathname={pathname}
          searchParams={search}
          noun={["delivery", "deliveries"]}
        />
      </section>
    </div>
  );
}
