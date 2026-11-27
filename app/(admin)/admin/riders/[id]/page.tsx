export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { Banknote, CircleCheckBig, History, Store, TriangleAlert, Truck, UserRound } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { can, requirePermissionOrRedirect } from "@/lib/auth-guard";
import { RIDER_ROLE } from "@/lib/outlet-guard";
import { idSchema, pageSlice, safeEnum } from "@/lib/validation";
import { DELIVERY_STATUS_LABELS } from "@/lib/constants";
import { ACTIVE_RIDER_STATUSES, RIDER_WHERE } from "@/lib/admin/riders";
import { actorNames, auditFor, deliveryActivity, newestFirst, type Activity } from "@/lib/admin/activity";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyRow, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { ActivityTimeline, DetailTabs, Facts, TextLink, dateTime, inr } from "@/components/admin/detail-blocks";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/shared/status-pill";
import { formatDate } from "@/lib/utils";

const PER_PAGE = 10;
const TABS = ["overview", "history", "cash", "activity"] as const;

export default async function AdminRiderPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermissionOrRedirect("outlet", "read");
  const [{ id }, searchParams] = await Promise.all([props.params, props.searchParams]);
  const parsed = idSchema.safeParse(id);
  const tab = safeEnum(searchParams.tab, TABS, "overview");
  const none = Promise.resolve([] as never[]);
  if (!parsed.success) notFound();

  const rider = await prisma.user.findFirst({
    where: { id: parsed.data, ...RIDER_WHERE },
    select: { id: true, name: true, email: true, phone: true, loginPhone: true, createdAt: true },
  });
  if (!rider) notFound();

  const mine = { riderId: rider.id };
  const doneAt = pageSlice(searchParams.page, PER_PAGE);
  const cashAt = pageSlice(searchParams.cashPage, PER_PAGE);
  const order = { select: { id: true, orderNumber: true, address: { select: { city: true, pincode: true } } } } as const;
  const outlet = { select: { id: true, name: true } } as const;

  const [canSeeUsers, outlets, delivered, failedCount, held, active, done, failed, cash, cashTotal, recent] = await Promise.all([
    can("user", "read"),
    prisma.membership.findMany({ where: { userId: rider.id, role: RIDER_ROLE }, distinct: ["outletId"], select: { outlet } }),
    prisma.delivery.count({ where: { ...mine, status: "DELIVERED" } }),
    prisma.delivery.count({ where: { ...mine, failReason: { not: null } } }),
    prisma.cashCollection.aggregate({ where: { ...mine, mode: "CASH", depositedAt: null }, _sum: { amount: true } }),
    prisma.delivery.findMany({
      where: { ...mine, status: { in: ACTIVE_RIDER_STATUSES } },
      orderBy: { updatedAt: "desc" },
      include: { order, outlet },
    }),
    tab !== "history"
      ? none
      : prisma.delivery.findMany({
          where: { ...mine, status: "DELIVERED" },
          orderBy: [{ deliveredAt: "desc" }, { id: "desc" }],
          skip: doneAt.skip,
          take: doneAt.take,
          include: { order, outlet, cashCollection: { select: { amount: true, mode: true } } },
        }),
    tab !== "history"
      ? none
      : prisma.delivery.findMany({
          where: { ...mine, failReason: { not: null } },
          orderBy: { updatedAt: "desc" },
          take: 20,
          include: { order, outlet },
        }),
    tab !== "cash"
      ? none
      : prisma.cashCollection.findMany({
          where: mine,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: cashAt.skip,
          take: cashAt.take,
          include: { outlet, delivery: { select: { order: { select: { id: true, orderNumber: true } } } } },
        }),
    prisma.cashCollection.count({ where: mine }),
    tab !== "activity"
      ? none
      : prisma.delivery.findMany({
          where: mine,
          orderBy: { updatedAt: "desc" },
          take: 100,
          include: { outlet: { select: { name: true } }, order: { select: { id: true, orderNumber: true } }, cashCollection: true },
        }),
  ]);
  const cashHeld = Number(held._sum.amount ?? 0);

  // The rider's own doing: what they did, being given a drop, and their cash counted in.
  const audits = (tab === "activity" ? await auditFor([rider.id, ...recent.map((d) => d.id)], 100) : []).filter(
    (a) =>
      a.actor === rider.id ||
      (rider.email !== null && a.actor === rider.email) ||
      a.resourceId === rider.id ||
      (a.action === "DELIVERY_RIDER" && (a.newData as { riderId?: string } | null)?.riderId === rider.id)
  );
  const name = await actorNames([...audits.map((a) => a.actor), ...recent.map((d) => d.cashCollection?.confirmedBy)]);
  const orderHref = (d: { order: { id: string } }) => `/admin/orders/${d.order.id}`;
  const self = `/admin/riders/${rider.id}`;

  const activity: Activity[] = newestFirst([
    ...deliveryActivity({
      deliveries: recent,
      audits,
      name,
      label: (d) => d.order.orderNumber,
      href: orderHref,
      // Offers, acceptances and closes are the outlet's; only a drop nobody audited is the rider's.
    }).filter((a) => !/^d[cax]-/.test(a.id)),
    ...recent.flatMap((d) =>
      d.cashCollection
        ? [
            {
              id: `c-${d.cashCollection.id}`,
              at: d.cashCollection.createdAt,
              kind: "cash" as const,
              who: rider.name ?? "The delivery person",
              what: `collected ${inr(d.cashCollection.amount)} ${d.cashCollection.mode === "CASH" ? "in cash" : "by UPI"} on ${d.order.orderNumber}`,
              href: orderHref(d),
            },
            ...(d.cashCollection.depositedAt && d.cashCollection.mode === "CASH"
              ? [
                  {
                    id: `cd-${d.cashCollection.id}`,
                    at: d.cashCollection.depositedAt,
                    kind: "cash" as const,
                    who: name(d.cashCollection.confirmedBy),
                    what: `counted in ${inr(d.cashCollection.amount)} from ${d.order.orderNumber}`,
                    href: orderHref(d),
                  },
                ]
              : []),
          ]
        : []
    ),
  ]);

  const orderCell = (d: { order: { id: string; orderNumber: string; address: { city: string; pincode: string } | null } }) => (
    <TableCell className="whitespace-nowrap">
      <TextLink href={orderHref(d)} mono peek={{ kind: "order", id: d.order.id }}>
        {d.order.orderNumber}
      </TextLink>
      {d.order.address && (
        <span className="block text-xs text-muted-foreground">
          {d.order.address.city} {d.order.address.pincode}
        </span>
      )}
    </TableCell>
  );
  const outletCell = (o: { id: string; name: string } | null) => (
    <TableCell className="text-sm whitespace-nowrap">
      {o ? (
        <TextLink href={`/admin/outlets/${o.id}`} peek={{ kind: "outlet", id: o.id }}>
          {o.name}
        </TextLink>
      ) : (
        "—"
      )}
    </TableCell>
  );

  return (
    <>
      <PageHeader
        title={rider.name ?? "No name given"}
        back={{ href: "/admin/riders", label: "Delivery people" }}
        description={`Delivery person${outlets.length ? ` for ${outlets.map((m) => m.outlet!.name).join(", ")}` : ", no longer at an outlet"}`}
        actions={
          <>
            {outlets[0]?.outlet && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/admin/outlets/${outlets[0].outlet.id}`}>
                  <Store aria-hidden />
                  {outlets[0].outlet.name}
                </Link>
              </Button>
            )}
            {canSeeUsers && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/admin/customers/${rider.id}`}>
                  <UserRound aria-hidden />
                  Customer profile
                </Link>
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile
          label="Delivered"
          value={delivered.toLocaleString("en-IN")}
          icon={<CircleCheckBig aria-hidden />}
          href={`${self}?tab=history`}
        />
        <StatTile label="With them now" value={active.length} hint="Given to them, not finished" icon={<Truck aria-hidden />} />
        <StatTile
          label="Failed attempts"
          value={failedCount}
          hint="Deliveries with a failed attempt"
          icon={<TriangleAlert aria-hidden />}
        />
        <StatTile
          label="Cash held"
          value={inr(cashHeld)}
          hint="Collected, not yet handed in"
          tone={cashHeld > 0 ? "warning" : "default"}
          icon={<Banknote aria-hidden />}
          href={`${self}?tab=cash`}
        />
      </div>

      <DetailTabs
        active={tab}
        pathname={self}
        searchParams={searchParams}
        tabs={[
          { value: "overview", label: "With them now", icon: Truck, count: active.length },
          { value: "history", label: "History", icon: CircleCheckBig, count: delivered },
          { value: "cash", label: "Cash", icon: Banknote, count: cashTotal },
          { value: "activity", label: "Activity", icon: History },
        ]}
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="min-w-0 space-y-4 xl:col-span-2">
          {tab === "overview" && (
            <Panel title="With them now" bodyClassName="p-0">
              {active.length === 0 ? (
                <EmptyRow message="Nothing with this delivery person right now" />
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Order</TableHead>
                        <TableHead>Outlet</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Since</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {active.map((d) => (
                        <TableRow key={d.id}>
                          {orderCell(d)}
                          {outletCell(d.outlet)}
                          <TableCell>
                            <StatusPill status={d.status} label={DELIVERY_STATUS_LABELS[d.status]} />
                          </TableCell>
                          <TableCell className="text-sm whitespace-nowrap text-muted-foreground">{dateTime(d.updatedAt)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </Panel>
          )}

          {tab === "history" && (
            <Panel title="Delivered" bodyClassName="p-0">
              {done.length === 0 ? (
                <EmptyRow message="Nothing delivered yet" />
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Order</TableHead>
                          <TableHead>Outlet</TableHead>
                          <TableHead>Handed over</TableHead>
                          <TableHead className="text-right">Cash on delivery</TableHead>
                          <TableHead>Delivered</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {done.map((d) => (
                          <TableRow key={d.id}>
                            {orderCell(d)}
                            {outletCell(d.outlet)}
                            <TableCell className="text-sm whitespace-nowrap">
                              {d.proofPhoto ? `Photo proof${d.proofNote ? ` · ${d.proofNote}` : ""}` : "Verified by OTP"}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap tabular-nums">
                              {d.cashCollection ? `${inr(d.cashCollection.amount)} ${d.cashCollection.mode === "CASH" ? "cash" : "UPI"}` : "—"}
                            </TableCell>
                            <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
                              {d.deliveredAt ? dateTime(d.deliveredAt) : "—"}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <AdminPagination
                    page={doneAt.page}
                    totalPages={doneAt.pages(delivered)}
                    total={delivered}
                    pathname={`/admin/riders/${rider.id}`}
                    searchParams={searchParams}
                    noun={["delivery", "deliveries"]}
                  />
                </>
              )}
            </Panel>
          )}

          {tab === "cash" && (
            <Panel title="Cash on delivery" description="What they collected at the door, and when the outlet counted it in." bodyClassName="p-0">
              {cash.length === 0 ? (
                <EmptyRow message="No cash on delivery collected" />
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Order</TableHead>
                          <TableHead>Outlet</TableHead>
                          <TableHead className="text-right">Amount</TableHead>
                          <TableHead>Handed in</TableHead>
                          <TableHead>Collected</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {cash.map((c) => (
                          <TableRow key={c.id}>
                            <TableCell className="whitespace-nowrap">
                              <TextLink href={`/admin/orders/${c.delivery.order.id}`} mono peek={{ kind: "order", id: c.delivery.order.id }}>
                                {c.delivery.order.orderNumber}
                              </TextLink>
                            </TableCell>
                            {outletCell(c.outlet)}
                            <TableCell className="text-right whitespace-nowrap tabular-nums">
                              {inr(c.amount)} {c.mode === "CASH" ? "cash" : "UPI"}
                            </TableCell>
                            <TableCell className="text-sm whitespace-nowrap">
                              {c.mode === "UPI" ? (
                                <span className="text-muted-foreground">Paid to the gateway</span>
                              ) : c.depositedAt ? (
                                dateTime(c.depositedAt)
                              ) : (
                                <StatusPill status="PENDING" label="Still with the delivery person" tone="warning" />
                              )}
                            </TableCell>
                            <TableCell className="text-sm whitespace-nowrap text-muted-foreground">{dateTime(c.createdAt)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <AdminPagination
                    page={cashAt.page}
                    totalPages={cashAt.pages(cashTotal)}
                    total={cashTotal}
                    pathname={`/admin/riders/${rider.id}`}
                    searchParams={searchParams}
                    param="cashPage"
                    noun={["collection", "collections"]}
                  />
                </>
              )}
            </Panel>
          )}

          {tab === "history" && failed.length > 0 && (
            <Panel title="Failed attempts" description="The latest 20, with the reason given for the last attempt." bodyClassName="p-0">
              <ul className="divide-y text-sm">
                {failed.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
                    <span className="min-w-0">
                      <TextLink href={orderHref(d)} mono peek={{ kind: "order", id: d.order.id }}>
                        {d.order.orderNumber}
                      </TextLink>
                      <span className="text-muted-foreground"> · {d.outlet?.name ?? "No outlet"}</span>
                      <span className="block text-pn-danger-ink">{d.failReason}</span>
                      <span className="block text-xs text-muted-foreground">
                        {d.attempts} {d.attempts === 1 ? "attempt" : "attempts"} · {dateTime(d.updatedAt)}
                      </span>
                    </span>
                    <StatusPill status={d.status} label={DELIVERY_STATUS_LABELS[d.status]} />
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {tab === "activity" && <ActivityTimeline items={activity} />}
        </div>

        <div className="min-w-0 space-y-4">
          <Panel title="Profile">
            <Facts
              items={[
                ["Phone", rider.phone],
                ["Login phone", rider.loginPhone],
                ["Email", rider.email],
                ["Joined", formatDate(rider.createdAt)],
                [
                  "Rides for",
                  outlets.length ? (
                    <span className="flex flex-col">
                      {outlets.map((m) => (
                        <TextLink key={m.outlet!.id} href={`/admin/outlets/${m.outlet!.id}`} peek={{ kind: "outlet", id: m.outlet!.id }}>
                          {m.outlet!.name}
                        </TextLink>
                      ))}
                    </span>
                  ) : (
                    "No outlet now"
                  ),
                ],
              ]}
            />
          </Panel>
        </div>
      </div>
    </>
  );
}
