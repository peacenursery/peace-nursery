export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { outletCan, outletRiders, requireOutletPage } from "@/lib/outlet-guard";
import { expireDeliveryDeadlines } from "@/lib/deliveries";
import { daysAgo } from "@/lib/outlet-products";
import { EmptyRow, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { ConfirmCashButton } from "@/components/outlet/confirm-cash-button";
import { PrivateImageGallery } from "@/components/customer/private-image-gallery";
import { AdminPagination, FilterTabs } from "@/components/admin/admin-pagination";
import { SearchInput } from "@/components/admin/search-input";
import { OUTLET_DELIVERY_INCLUDE } from "@/components/outlet/delivery-card";
import { BulkOrdersBar } from "@/components/outlet/bulk-orders-bar";
import { OutletOrdersTable } from "@/components/outlet/orders-table";
import { readSort, SortableHead } from "@/components/admin/sortable-head";
import { pageSlice, safeQueryString } from "@/lib/validation";

const VIEWS = ["new", "pack", "out", "done", "complaints"] as const;
type View = (typeof VIEWS)[number] | "";

/** The statuses each tab shows. "" (Needs you) is new + to pack + failed. */
const STATUSES: Record<Exclude<View, "complaints">, string[]> = {
  "": ["OFFERED", "ACCEPTED", "PREPARING", "READY", "DELIVERY_FAILED"],
  new: ["OFFERED"],
  pack: ["ACCEPTED", "PREPARING", "READY", "DELIVERY_FAILED"],
  out: ["OUT_FOR_DELIVERY", "SHIPPED"],
  done: ["DELIVERED"],
};

/**
 * The outlet's orders (plan §9.3), one tab per step: answer new ones before
 * the deadline, pack and hand over, then follow them out the door. Every
 * step is a button on the order itself, and ticked orders move together.
 */
export default async function OutletOrdersPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const search = (await props.searchParams) ?? {};
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_order", "read")) notFound();
  const outletId = access.outlet.id;

  // Lapsed offers move on before the page shows them as still waiting.
  await expireDeliveryDeadlines().catch((error) => console.error("[orders] deadline sweep failed", error));

  const view: View = VIEWS.includes(search.view as never) ? (search.view as View) : "";
  const q = safeQueryString(typeof search.search === "string" ? search.search : undefined);
  const at = pageSlice(search.page, 50);
  const pathname = `/outlet/${slug}/orders`;
  // Open work: soonest deadline first. Delivered: newest first.
  const sort = readSort(search, ["due", "placed", "order", "status"] as const, view === "done" ? ["placed", "desc"] : ["due", "asc"]);
  const orderBy: Prisma.DeliveryOrderByWithRelationInput[] =
    sort.key === "due"
      ? [{ offerExpiresAt: { sort: sort.dir, nulls: "last" } }, { createdAt: sort.dir }]
      : sort.key === "order"
        ? [{ order: { orderNumber: sort.dir } }]
        : sort.key === "status"
          ? [{ status: sort.dir }, { createdAt: "asc" }]
          : view === "done"
            ? [{ deliveredAt: sort.dir }]
            : [{ createdAt: sort.dir }];

  // Order number, or the customer's name or phone.
  const byOrder: Prisma.DeliveryWhereInput = q
    ? {
        order: {
          OR: [
            { orderNumber: { contains: q, mode: "insensitive" } },
            { address: { name: { contains: q, mode: "insensitive" } } },
            { address: { phone: { contains: q } } },
            { addressId: null, user: { name: { contains: q, mode: "insensitive" } } },
          ],
        },
      }
    : {};
  const count = (statuses: string[]) => prisma.delivery.count({ where: { outletId, status: { in: statuses }, ...byOrder } });
  const complaintWhere = { delivery: { outletId }, createdAt: { gt: daysAgo(60) } };

  const [riders, cash, nNew, nPack, nOut, nDone, nComplaints, doneThisWeek] = await Promise.all([
    outletRiders(outletId),
    prisma.cashCollection.groupBy({
      by: ["riderId"],
      where: { outletId, mode: "CASH", depositedAt: null },
      _sum: { amount: true },
      _count: true,
    }),
    count(STATUSES.new),
    count(STATUSES.pack),
    count(STATUSES.out),
    count(STATUSES.done),
    prisma.returnRequest.count({ where: complaintWhere }),
    prisma.delivery.count({ where: { outletId, status: "DELIVERED", deliveredAt: { gt: daysAgo(7) } } }),
  ]);
  const riderOptions = riders.map((r) => ({ id: r.id, label: r.name ?? r.email ?? r.phone ?? "Delivery person" }));
  const riderName = (id: string | null) => riderOptions.find((r) => r.id === id)?.label ?? null;
  const canAccept = outletCan(access, "outlet_order", "accept");
  const canUpdate = outletCan(access, "outlet_order", "update");

  const statuses = view === "complaints" ? [] : STATUSES[view];
  const total = view === "complaints" ? nComplaints : ({ "": nNew + nPack, new: nNew, pack: nPack, out: nOut, done: nDone } as const)[view];
  const [deliveries, complaints] = await Promise.all([
    view === "complaints"
      ? []
      : prisma.delivery.findMany({
          where: { outletId, status: { in: statuses }, ...byOrder },
          include: OUTLET_DELIVERY_INCLUDE,
          orderBy: [...orderBy, { id: "desc" }],
          skip: at.skip,
          take: at.take,
        }),
    view === "complaints"
      ? prisma.returnRequest.findMany({
          where: complaintWhere,
          select: {
            id: true,
            reason: true,
            description: true,
            images: true,
            itemIds: true,
            status: true,
            resolution: true,
            outletAtFault: true,
            adminNotes: true,
            order: { select: { orderNumber: true, items: { select: { id: true, name: true, quantity: true } } } },
          },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: at.skip,
          take: at.take,
        })
      : [],
  ]);

  // Bulk steps that make sense for what's on screen.
  const bulkSteps = [
    ...(canAccept && deliveries.some((d) => d.status === "OFFERED") ? (["accept"] as const) : []),
    ...(canUpdate && deliveries.some((d) => d.status === "ACCEPTED") ? (["prepare"] as const) : []),
    ...(canUpdate && deliveries.some((d) => d.status === "PREPARING") ? (["pack"] as const) : []),
  ];
  const cashTotal = cash.reduce((n, c) => n + Number(c._sum.amount ?? 0), 0);

  return (
    <>
      <PageHeader
        title="Orders"
        description="Accept each new order before its deadline, pack it, hand it to a delivery person. One you can't do goes to another nursery, so the customer still gets it."
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="New, to accept" value={nNew} tone={nNew ? "warning" : "default"} href={`${pathname}?view=new`} />
        <StatTile label="To pack" value={nPack} href={`${pathname}?view=pack`} />
        <StatTile label="Delivered this week" value={doneThisWeek} href={`${pathname}?view=done`} />
        <StatTile
          label="Cash with delivery people"
          value={`₹${cashTotal.toLocaleString("en-IN")}`}
          hint={cash.length ? "Confirm below once counted" : "All handed in"}
          tone={cash.length ? "warning" : "default"}
        />
      </div>

      {cash.length > 0 && (
        <Panel
          title="Cash to confirm"
          description="Cash on delivery your delivery people collected and haven't handed in. Confirm once you've counted it."
          bodyClassName="p-0"
        >
          <ul className="divide-y">
            {cash.map((c) => (
              <li key={c.riderId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm">
                <span>
                  <span className="font-medium">{riderName(c.riderId) ?? "Former delivery person"}</span> · ₹
                  {Number(c._sum.amount ?? 0).toLocaleString("en-IN")} from {c._count} drop{c._count === 1 ? "" : "s"}
                </span>
                {canAccept && <ConfirmCashButton slug={slug} riderId={c.riderId} name={riderName(c.riderId) ?? "Former delivery person"} amount={Number(c._sum.amount ?? 0)} />}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel bodyClassName="p-0">
        <div className="space-y-3 border-b px-5 py-4">
          {view !== "complaints" && <SearchInput placeholder="Order number, customer name or phone" label="Search orders" />}
          <FilterTabs
            param="view"
            label="Order views"
            allLabel={`Needs you · ${nNew + nPack}`}
            options={[
              { value: "new", label: "New", count: nNew },
              { value: "pack", label: "To pack", count: nPack },
              { value: "out", label: "Out for delivery", count: nOut },
              { value: "done", label: "Delivered", count: nDone },
              { value: "complaints", label: "Complaints", count: nComplaints },
            ]}
            active={view}
            pathname={pathname}
            searchParams={{ ...search, sort: undefined, dir: undefined }}
          />
        </div>

        {view === "complaints" ? (
          <>
            {complaints.length === 0 ? (
              <EmptyRow message="No complaints" hint="Good. Customers' reports about your deliveries in the last 60 days show up here." />
            ) : (
              <ul className="divide-y">
                {complaints.map((c) => (
                  <li key={c.id} className="space-y-1 px-5 py-4 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <p className="font-medium">
                        {c.order.orderNumber} · {c.reason}
                      </p>
                      <StatusPill status={c.status} />
                    </div>
                    <p className="text-muted-foreground">
                      {c.order.items
                        .filter((i) => c.itemIds.includes(i.id))
                        .map((i) => `${i.quantity} × ${i.name}`)
                        .join(", ")}
                    </p>
                    {c.description && <p>{c.description}</p>}
                    {c.images.length > 0 && <PrivateImageGallery keys={c.images} alt="Customer's photo" size={56} />}
                    {c.resolution && (
                      <p className="text-muted-foreground">
                        Decided: {c.resolution.toLowerCase()}
                        {c.outletAtFault ? ", your outlet at fault" : ""}
                        {c.adminNotes ? `. ${c.adminNotes}` : ""}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <AdminPagination page={at.page} totalPages={at.pages(total)} total={total} pathname={pathname} searchParams={search} noun={["complaint", "complaints"]} />
          </>
        ) : (
          <>
            {bulkSteps.length > 0 && <BulkOrdersBar slug={slug} steps={[...bulkSteps]} riders={riderOptions} />}
            {deliveries.length === 0 ? (
              <EmptyRow
                message={q ? "No order matches that" : view === "" ? "Nothing needs you right now" : "Nothing here"}
                hint={view === "" && !q ? "New orders show up here with the time you have to answer them." : undefined}
              />
            ) : (
              <OutletOrdersTable
                deliveries={deliveries}
                slug={slug}
                riders={riderOptions}
                canAccept={canAccept}
                canUpdate={canUpdate}
                done={view === "done"}
                selectable={bulkSteps.length > 0}
                heads={{
                  order: <SortableHead label="Order" sortKey="order" current={sort} pathname={pathname} searchParams={search} className={bulkSteps.length ? undefined : "pl-5"} />,
                  due:
                    view === "done" ? (
                      <SortableHead label="Delivered" sortKey="placed" current={sort} pathname={pathname} searchParams={search} />
                    ) : (
                      <SortableHead label="Due" sortKey="due" current={sort} pathname={pathname} searchParams={search} />
                    ),
                  status: <SortableHead label="Status" sortKey="status" current={sort} pathname={pathname} searchParams={search} />,
                }}
              />
            )}
            <AdminPagination page={at.page} totalPages={at.pages(total)} total={total} pathname={pathname} searchParams={search} noun={["order", "orders"]} />
          </>
        )}
      </Panel>
    </>
  );
}
