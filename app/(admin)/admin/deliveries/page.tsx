export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { can, requirePermissionOrRedirect } from "@/lib/auth-guard";
import { reassignOptions } from "@/lib/coverage";
import { expireDeliveryDeadlines } from "@/lib/deliveries";
import { ADMIN_ITEMS_PER_PAGE, DELIVERY_STATUS_LABELS, deliveryStatusLabel, deliveryWay, OPEN_DELIVERY_STATUSES } from "@/lib/constants";
import { pageSlice } from "@/lib/validation";
import Link from "next/link";
import { EntityPeek } from "@/components/shared/entity-peek";
import { EmptyRow, Notice, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { AdminPagination, FilterTabs } from "@/components/admin/admin-pagination";
import { SearchInput } from "@/components/admin/search-input";
import { StatusPill } from "@/components/shared/status-pill";
import { DeliveryOverride } from "@/components/admin/delivery-override";
import { SortableHead, readSort } from "@/components/admin/sortable-head";
import { TextLink, timeAgo } from "@/components/admin/detail-blocks";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const time = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  hour: "numeric",
  minute: "2-digit",
  day: "numeric",
  month: "short",
});

/**
 * The deliveries that need a person (plan §6.5, §9.2): ones nobody could
 * take, offers still waiting on an outlet, and refunds the gateway refused.
 */
const LIVE_STATUSES = OPEN_DELIVERY_STATUSES.filter((s) => s !== "OFFERED");
const SORT_KEYS = ["created", "updated", "order", "outlet", "status"] as const;

export default async function DeliveriesPage(props: PageProps<"/admin/deliveries">) {
  const searchParams = await props.searchParams;
  const status =
    typeof searchParams.status === "string" && LIVE_STATUSES.includes(searchParams.status) ? searchParams.status : undefined;
  const search = typeof searchParams.search === "string" ? searchParams.search.trim().slice(0, 40) : "";
  await requirePermissionOrRedirect("order", "read");
  await expireDeliveryDeadlines().catch((error) => console.error("[deliveries] deadline sweep failed", error));
  const [canReassign, canCancel] = await Promise.all([can("order", "reassign"), can("order", "cancel")]);

  const include = {
    outlet: { select: { name: true } },
    rider: { select: { id: true, name: true } },
    items: { where: { cancelledAt: null }, select: { id: true, name: true, quantity: true, kind: true } },
    order: {
      select: {
        id: true,
        orderNumber: true,
        address: { select: { pincode: true, latitude: true, longitude: true } },
      },
    },
  } as const;

  const liveWhere = {
    status: status ?? { in: LIVE_STATUSES },
    ...(search ? { order: { orderNumber: { contains: search, mode: "insensitive" as const } } } : {}),
  };
  const at = pageSlice(searchParams.page, ADMIN_ITEMS_PER_PAGE);
  const sort = readSort(searchParams, SORT_KEYS, ["created", "asc"]);
  const liveOrder = {
    created: { createdAt: sort.dir },
    updated: { updatedAt: sort.dir },
    order: { order: { orderNumber: sort.dir } },
    outlet: { outlet: { name: sort.dir } },
    status: { status: sort.dir },
  }[sort.key];
  const [held, offered, live, liveMatching, refunds, cash, liveCounts] = await Promise.all([
    prisma.delivery.findMany({ where: { status: "ON_HOLD" }, include, orderBy: { holdExpiresAt: "asc" } }),
    prisma.delivery.findMany({ where: { status: "OFFERED" }, include, orderBy: { offerExpiresAt: "asc" } }),
    prisma.delivery.findMany({
      where: liveWhere,
      include,
      orderBy: [liveOrder, { id: "asc" }],
      skip: at.skip,
      take: at.take,
    }),
    prisma.delivery.count({ where: liveWhere }),
    prisma.refund.findMany({
      where: { status: { in: ["FAILED", "PENDING"] } },
      include: { order: { select: { orderNumber: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.cashCollection.groupBy({
      by: ["outletId"],
      where: { mode: "CASH", depositedAt: null },
      _sum: { amount: true },
      _min: { createdAt: true },
    }),
    prisma.delivery.groupBy({ by: ["status"], where: { status: { in: LIVE_STATUSES } }, _count: true }),
  ]);
  const countOf = new Map(liveCounts.map((c) => [c.status, c._count]));
  const liveTotal = liveCounts.reduce((n, c) => n + c._count, 0);
  const cashTotal = cash.reduce((n, c) => n + Number(c._sum.amount ?? 0), 0);
  const cashOutlets = new Map(
    (
      await prisma.outlet.findMany({ where: { id: { in: cash.map((c) => c.outletId) } }, select: { id: true, name: true } })
    ).map((o) => [o.id, o.name])
  );

  // Who could take each delivery that may move: outlets reaching its address.
  const movable = [...held, ...offered, ...live.filter((d) => ["ACCEPTED", "PREPARING", "READY"].includes(d.status))];
  const options = await reassignOptions(movable);

  const sortProps = { current: sort, pathname: "/admin/deliveries", searchParams };

  const row = (d: (typeof held)[number], note?: string) => (
    <li key={d.id} className="space-y-2 px-5 py-3.5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <p className="font-medium">
            <EntityPeek kind="order" id={d.order.id} href={`/admin/orders/${d.order.id}`} className="font-mono hover:underline">
              {d.order.orderNumber}
            </EntityPeek>
            <span className="text-sm font-normal text-muted-foreground">
              {" "}
              ·{" "}
              {d.outletId && d.outlet ? (
                <EntityPeek kind="outlet" id={d.outletId} href={`/admin/outlets/${d.outletId}`} className="hover:underline">
                  {d.outlet.name}
                </EntityPeek>
              ) : (
                "No shop"
              )}{" "}
              · {deliveryWay(d.mode)}{d.order.address && ` · ${d.order.address.pincode}`}
              {d.rider && (
                <>
                  {" "}
                  · delivery person{" "}
                  <Link href={`/admin/riders/${d.rider.id}`} className="hover:underline">
                    {d.rider.name ?? "unnamed"}
                  </Link>
                </>
              )}
            </span>
          </p>
          {/* One line of items: the list was a row each, which made 30 deliveries a 5,000px page. */}
          <p className="truncate text-sm text-muted-foreground">
            {d.items.map((i) => `${i.quantity} × ${i.name}${i.kind === "OUTLET" ? " (shop product)" : ""}`).join(", ")}
          </p>
          {note && <p className="text-sm text-pn-warning-ink">{note}</p>}
        </div>
        <StatusPill status={d.status} label={deliveryStatusLabel(d)} />
      </div>
      {(options.has(d.id) || canCancel) && (
        <DeliveryOverride
          deliveryId={d.id}
          orderNumber={d.order.orderNumber}
          outlets={d.items.some((i) => i.kind === "OUTLET") ? [] : (options.get(d.id) ?? [])}
          canReassign={canReassign}
          canCancel={canCancel && !["OUT_FOR_DELIVERY", "SHIPPED"].includes(d.status)}
        />
      )}
    </li>
  );

  return (
    <>
      <PageHeader
        title="Deliveries"
        description="One delivery per shop per order. What no shop accepts in time waits here, then is cancelled and refunded."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Nobody could take" value={held.length} tone={held.length ? "warning" : "default"} hint="Cancelled and refunded if left" />
        <StatTile label="Waiting to accept" value={offered.length} hint="Offered to a shop" />
        <StatTile label="On their way" value={liveTotal} hint="Accepted, packing or out" />
        <StatTile
          label="Cash not handed in"
          value={`₹${cashTotal.toLocaleString("en-IN")}`}
          tone={cashTotal ? "warning" : "default"}
          hint={cash.length ? `${cash.length} shop${cash.length > 1 ? "s" : ""}` : "All settled"}
        />
      </div>

      {held.length === 0 && offered.length === 0 && refunds.length === 0 ? (
        <Notice tone="success">Nothing needs you right now: every delivery has a shop.</Notice>
      ) : null}

      {held.length > 0 && (
        <Panel className="scroll-mt-20" title={`Nobody could take these (${held.length})`} description="Give each to another shop, or cancel and refund." bodyClassName="p-0">
          <ul className="divide-y">
            {held.map((d) =>
              row(d, d.holdExpiresAt ? `Cancelled and refunded automatically at ${time.format(d.holdExpiresAt)}` : undefined)
            )}
          </ul>
        </Panel>
      )}

      {offered.length > 0 && (
        <Panel title={`Waiting for a shop to accept (${offered.length})`} bodyClassName="p-0">
          <ul className="divide-y">
            {offered.map((d) => row(d, d.offerExpiresAt ? `Moves on at ${time.format(d.offerExpiresAt)}` : undefined))}
          </ul>
        </Panel>
      )}

      {cash.length > 0 && (
        <Panel
          title="Cash on delivery not handed in"
          description="Collected by delivery people and not yet confirmed by their shop."
          bodyClassName="p-0"
        >
          <ul className="divide-y">
            {cash.map((c) => (
              <li key={c.outletId} className="flex flex-wrap justify-between gap-3 px-5 py-4 text-sm">
                <EntityPeek kind="outlet" id={c.outletId} href={`/admin/outlets/${c.outletId}`} className="font-medium hover:underline">
                  {cashOutlets.get(c.outletId) ?? c.outletId}
                </EntityPeek>
                <span>
                  ₹{Number(c._sum.amount ?? 0).toLocaleString("en-IN")}
                  {c._min.createdAt && (
                    <span className="text-muted-foreground"> · oldest {time.format(c._min.createdAt)}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {refunds.length > 0 && (
        <Panel
          title={`Refunds to settle by hand (${refunds.length})`}
          description="The gateway refused these or they were paid another way. Refund from the Cashfree dashboard and note it on the order."
          bodyClassName="p-0"
        >
          <ul className="divide-y">
            {refunds.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm">
                <span>
                  <EntityPeek kind="order" id={r.orderId} href={`/admin/orders/${r.orderId}`} className="font-mono font-medium hover:underline">
                    {r.order.orderNumber}
                  </EntityPeek>{" "}
                  · ₹{Number(r.amount).toLocaleString("en-IN")} ·{" "}
                  {r.reason}
                  {r.error && <span className="block text-muted-foreground">{r.error}</span>}
                </span>
                <StatusPill status={r.status} />
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="On their way" bodyClassName="p-0">
        <div className="space-y-3 border-b border-border px-5 py-4">
          <SearchInput placeholder="Order number…" label="Search deliveries by order number" />
          <FilterTabs
            param="status"
            label="Filter by delivery status"
            options={LIVE_STATUSES.map((s) => ({ value: s, label: DELIVERY_STATUS_LABELS[s], count: countOf.get(s) ?? 0 }))}
            active={status}
            pathname="/admin/deliveries"
            searchParams={searchParams}
          />
        </div>
        {live.length === 0 ? (
          <EmptyRow message={status || search ? "No deliveries match that" : "Nothing in progress"} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <SortableHead label="Order" sortKey="order" {...sortProps} />
                <SortableHead label="Shop" sortKey="outlet" {...sortProps} className="hidden md:table-cell" />
                <TableHead className="hidden lg:table-cell">Items</TableHead>
                <TableHead className="hidden xl:table-cell">Delivery person</TableHead>
                <SortableHead label="Status" sortKey="status" {...sortProps} />
                <SortableHead label="Placed" sortKey="created" {...sortProps} className="hidden md:table-cell" />
                <SortableHead label="Updated" sortKey="updated" {...sortProps} align="right" className="hidden sm:table-cell" />
                <TableHead className="w-10">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {live.map((d) => {
                const items = d.items.map((i) => `${i.quantity} × ${i.name}${i.kind === "OUTLET" ? " (shop product)" : ""}`).join(", ");
                const count = d.items.reduce((n, i) => n + i.quantity, 0);
                return (
                  <TableRow key={d.id}>
                    <TableCell className="whitespace-nowrap">
                      <TextLink href={`/admin/orders/${d.order.id}`} mono peek={{ kind: "order", id: d.order.id }}>
                        {d.order.orderNumber}
                      </TextLink>
                      <p className="text-xs text-muted-foreground">
                        {deliveryWay(d.mode)}{d.order.address && ` · ${d.order.address.pincode}`}
                      </p>
                      {/* Outlet and age hide on a phone; keep them here. */}
                      <p className="text-xs whitespace-normal text-muted-foreground md:hidden">
                        {d.outlet?.name ?? "No shop"} · {timeAgo(d.updatedAt)}
                      </p>
                    </TableCell>
                    <TableCell className="hidden max-w-48 md:table-cell">
                      {d.outletId && d.outlet ? (
                        <TextLink href={`/admin/outlets/${d.outletId}`} peek={{ kind: "outlet", id: d.outletId }}>
                          {d.outlet.name}
                        </TextLink>
                      ) : (
                        <span className="text-muted-foreground">No shop</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden max-w-56 lg:table-cell">
                      <p className="truncate text-sm" title={items}>
                        {items}
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {count} item{count === 1 ? "" : "s"}
                      </p>
                    </TableCell>
                    <TableCell className="hidden text-sm xl:table-cell">
                      {d.rider ? (
                        <TextLink href={`/admin/riders/${d.rider.id}`} peek={{ kind: "rider", id: d.rider.id }}>{d.rider.name ?? "Unnamed"}</TextLink>
                      ) : (
                        <span className="text-muted-foreground">{d.mode === "COURIER" ? (d.courierName ?? "Courier") : d.mode === "PICKUP" ? "None needed" : "Not yet"}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusPill status={d.status} label={deliveryStatusLabel(d)} />
                      {d.status === "DELIVERY_FAILED" && d.failReason && (
                        <p className="mt-1 max-w-56 truncate text-xs text-pn-danger-ink" title={d.failReason}>
                          {d.failReason}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-sm whitespace-nowrap text-muted-foreground md:table-cell">
                      {time.format(d.createdAt)}
                    </TableCell>
                    <TableCell className="hidden text-right text-sm whitespace-nowrap text-muted-foreground sm:table-cell" title={time.format(d.updatedAt)}>
                      {timeAgo(d.updatedAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <DeliveryOverride
                        compact
                        deliveryId={d.id}
                        orderNumber={d.order.orderNumber}
                        outlets={d.items.some((i) => i.kind === "OUTLET") ? [] : (options.get(d.id) ?? [])}
                        canReassign={canReassign}
                        canCancel={canCancel && !["OUT_FOR_DELIVERY", "SHIPPED"].includes(d.status)}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
        <AdminPagination
          page={at.page}
          totalPages={at.pages(liveMatching)}
          total={liveMatching}
          pathname="/admin/deliveries"
          searchParams={searchParams}
          noun={["delivery", "deliveries"]}
        />
      </Panel>
    </>
  );
}
