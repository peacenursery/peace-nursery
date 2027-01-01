export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, Ban, Boxes, Eye, History, LayoutList, MapPinned, ScrollText, TriangleAlert, Truck, Users, Wallet } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { can, requirePermissionOrRedirect } from "@/lib/auth-guard";
import { idSchema, safeEnum } from "@/lib/validation";
import { RIDER_ROLE } from "@/lib/outlet-guard";
import { walletSummary } from "@/lib/settlement";
import { deliveryStatusLabel, deliveryWay, orderStatusLabel, WITHDRAWAL_STATUS_LABELS } from "@/lib/constants";
import { shopActivity } from "@/lib/admin/activity";
import { DetailTabs, RecordActivity, Facts, TextLink, dateTime, inr } from "@/components/admin/detail-blocks";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyRow, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { OutletFormDialog } from "@/components/admin/outlet-form-dialog";
import { ServiceAreaDialog } from "@/components/admin/service-area-dialog";
import { BusyTimesPanels, TopProductsPanel } from "@/components/shared/management-insights";
import { AreasMapPanel } from "@/components/shared/areas-map-loader";

/** Where the map opens when an outlet has no coordinates yet (Hazaribagh). */
const DEFAULT_CENTRE = { lat: 23.9925, lng: 85.3637 };
const TABS = ["overview", "deliveries", "team", "areas", "money", "activity"] as const;

export default async function OutletPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermissionOrRedirect("outlet", "read");
  const [{ id }, searchParams] = await Promise.all([props.params, props.searchParams]);
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) notFound();

  const outlet = await prisma.outlet.findUnique({
    where: { id: parsed.data },
    include: {
      serviceAreas: { orderBy: { createdAt: "asc" } },
      _count: { select: { inventory: true, products: true } },
    },
  });
  if (!outlet) notFound();

  const [canSeeFinance, canSeeUsers, canSeeOrders] = await Promise.all([
    can("finance", "read"),
    can("user", "read"),
    can("order", "read"),
  ]);
  // Money is finance's; without it the tab isn't there and the URL falls back to the overview.
  const tab = safeEnum(searchParams.tab, canSeeFinance ? TABS : TABS.filter((t) => t !== "money"), "overview");
  const isActivity = tab === "activity";
  const none = Promise.resolve([] as never[]);
  const at = { outletId: outlet.id };
  const [team, riderRows, low, out, wallet, deliveryCount, deliveries, withdrawals] = await Promise.all([
    prisma.membership.findMany({
      where: at,
      orderBy: { createdAt: "asc" },
      select: {
        role: { select: { name: true } },
        createdAt: true,
        user: { select: { id: true, name: true, email: true, phone: true } },
      },
    }),
    prisma.membership.findMany({ where: { ...at, role: RIDER_ROLE }, select: { userId: true } }),
    prisma.inventory.count({ where: { ...at, available: { lte: prisma.inventory.fields.lowStockThreshold } } }),
    prisma.inventory.count({ where: { ...at, available: { lte: 0 } } }),
    canSeeFinance && (tab === "overview" || tab === "money") ? walletSummary(outlet.id) : null,
    prisma.delivery.count({ where: at }),
    tab !== "overview" && tab !== "deliveries"
      ? none
      : prisma.delivery.findMany({
          where: at,
          orderBy: { createdAt: "desc" },
          take: tab === "overview" ? 5 : 30,
          include: {
            order: { select: { id: true, orderNumber: true, status: true } },
            rider: { select: { id: true, name: true } },
            outlet: { select: { name: true } },
          },
        }),
    canSeeFinance && tab === "money"
      ? prisma.withdrawalRequest.findMany({ where: at, orderBy: { createdAt: "desc" }, take: 20 })
      : [],
  ]);
  const riders = new Set(riderRows.map((r) => r.userId));
  const people = [...new Map(team.map((m) => [m.user.id, m.user])).values()].map((user) => ({
    user,
    roles: team.filter((m) => m.user.id === user.id).map((m) => m.role.name.replace(/^Outlet /, "")),
    since: team.find((m) => m.user.id === user.id)!.createdAt,
  }));

  const orderHref = (oid: string) => (canSeeOrders ? `/admin/orders/${oid}` : undefined);

  const activity = isActivity
    ? await shopActivity(outlet, { money: canSeeFinance, orderHref })
    : [];

  const centre = {
    lat: outlet.latitude ?? DEFAULT_CENTRE.lat,
    lng: outlet.longitude ?? DEFAULT_CENTRE.lng,
  };
  const { serviceAreas, _count, createdAt, updatedAt, ...editable } = outlet;
  void createdAt;
  void updatedAt;

  return (
    <>
      <PageHeader
        title={outlet.name}
        back={{ href: "/admin/outlets", label: "Shops" }}
        description={`${outlet.type === "OWN" ? "Own shop" : "Partner nursery"} · ${outlet.addressLine1}, ${outlet.city} ${outlet.pincode} · ${_count.inventory} stock lines · ${_count.products} own ${_count.products === 1 ? "product" : "products"}`}
        actions={
          <>
            <StatusPill status={outlet.status} />
            {outlet.courierEnabled && (
              <StatusPill
                status="COURIER"
                tone="info"
                label={`Courier · ${outlet.courierEtaDaysMin}–${outlet.courierEtaDaysMax} days`}
              />
            )}
            {outlet.pausedUntil && outlet.pausedUntil > new Date() && (
              <StatusPill status="PAUSED" tone="warning" label={`Paused by the shop until ${dateTime(outlet.pausedUntil)}`} />
            )}
            <Button variant="outline" size="sm" asChild>
              <Link href={`/outlet/${outlet.slug}`}>
                <Eye aria-hidden />
                View as shop
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/admin/stock?outlet=${outlet.id}`}>
                <Boxes aria-hidden />
                Stock
              </Link>
            </Button>
            {canSeeFinance && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/admin/finance?tab=ledger&outlet=${outlet.id}`}>
                  <ScrollText aria-hidden />
                  Ledger
                </Link>
              </Button>
            )}
            {outlet.status === "ACTIVE" && (
              <Button variant="outline" size="sm" asChild>
                <a href={`/store/${outlet.slug}`} target="_blank" rel="noopener noreferrer">
                  Store page
                  <ArrowUpRight aria-hidden />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </Button>
            )}
            <OutletFormDialog
              outlet={{
                ...editable,
                type: editable.type as "OWN" | "PARTNER",
                status: editable.status as "APPLIED" | "ACTIVE" | "SUSPENDED" | "REJECTED",
              }}
            />
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="Stock lines" value={_count.inventory} icon={<Boxes aria-hidden />} href={`/admin/stock?outlet=${outlet.id}`} />
        <StatTile
          label="Running low"
          value={low}
          hint="At or under the threshold"
          tone={low > 0 ? "warning" : "default"}
          icon={<TriangleAlert aria-hidden />}
          href={`/admin/stock?outlet=${outlet.id}&level=low`}
        />
        <StatTile
          label="Out of stock"
          value={out}
          hint="Can't be sold here"
          tone={out > 0 ? "warning" : "default"}
          icon={<Ban aria-hidden />}
          href={`/admin/stock?outlet=${outlet.id}&level=out`}
        />
        <StatTile
          label="Team"
          value={people.length}
          hint={`${riders.size} can deliver`}
          icon={<Users aria-hidden />}
          href={`/admin/outlets/${outlet.id}?tab=team`}
        />
      </div>

      <DetailTabs
        active={tab}
        pathname={`/admin/outlets/${outlet.id}`}
        searchParams={searchParams}
        tabs={[
          { value: "overview", label: "Overview", icon: LayoutList },
          { value: "deliveries", label: "Deliveries", icon: Truck, count: deliveryCount },
          { value: "team", label: "Team", icon: Users, count: people.length },
          { value: "areas", label: "Areas", icon: MapPinned, count: serviceAreas.length },
          ...(canSeeFinance ? [{ value: "money", label: "Money", icon: Wallet }] : []),
          { value: "activity", label: "Activity", icon: History },
        ]}
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="min-w-0 space-y-4 xl:col-span-2">
          {tab === "areas" && (
            <Panel
              title="Delivery areas"
              description="Where this shop delivers with its own delivery people. A pincode in any active area sees this shop's products."
              actions={<ServiceAreaDialog outletId={outlet.id} outletCentre={centre} />}
              bodyClassName="p-0"
            >
              {serviceAreas.length > 0 && (
                <div className="border-b border-border p-5">
                  <AreasMapPanel centre={centre} outletName={outlet.name} areas={serviceAreas} />
                </div>
              )}
              {serviceAreas.length === 0 ? (
                <EmptyRow
                  message="No delivery areas"
                  hint={
                    outlet.courierEnabled
                      ? "This shop ships by courier only."
                      : "Customers won't see this shop until it has one."
                  }
                />
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Area</TableHead>
                        <TableHead className="hidden md:table-cell">Pincodes</TableHead>
                        <TableHead>Delivers in</TableHead>
                        <TableHead className="hidden md:table-cell">Coverage</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="w-[1%]" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {serviceAreas.map((area) => (
                        <TableRow key={area.id}>
                          <TableCell className="font-medium">{area.name}</TableCell>
                          <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                            {area.pincodes.join(", ") || "—"}
                          </TableCell>
                          <TableCell>
                            {area.etaDaysMin === area.etaDaysMax
                              ? `${area.etaDaysMin} days`
                              : `${area.etaDaysMin}–${area.etaDaysMax} days`}
                          </TableCell>
                          <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                            {area.h3Cells.length > 0
                              ? `${area.h3Cells.length} cells · ${area.mode === "MANUAL" ? "hand-drawn" : "radius"}`
                              : "Pincodes only"}
                          </TableCell>
                          <TableCell>
                            <StatusPill status={area.isActive ? "ACTIVE" : "PAUSED"} />
                          </TableCell>
                          <TableCell>
                            <ServiceAreaDialog outletId={outlet.id} outletCentre={centre} area={area} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </Panel>
          )}

          {(tab === "overview" || tab === "deliveries") && (
            <Panel
              title={tab === "overview" ? "Latest deliveries" : "Recent deliveries"}
              description={tab === "overview" ? undefined : "The latest 30 given to this shop."}
              actions={
                tab === "overview" && deliveryCount > deliveries.length ? (
                  <TextLink href={`/admin/outlets/${outlet.id}?tab=deliveries`}>See more</TextLink>
                ) : undefined
              }
              bodyClassName="p-0"
            >
              {deliveries.length === 0 ? (
                <EmptyRow message="No deliveries yet" />
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Order</TableHead>
                        <TableHead>Delivery</TableHead>
                        <TableHead>Delivery person</TableHead>
                        <TableHead className="text-right">Fee</TableHead>
                        <TableHead>Given</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {deliveries.map((d) => (
                        <TableRow key={d.id}>
                          <TableCell className="whitespace-nowrap">
                            {orderHref(d.order.id) ? (
                              <TextLink href={orderHref(d.order.id)!} mono peek={{ kind: "order", id: d.order.id }}>
                                {d.order.orderNumber}
                              </TextLink>
                            ) : (
                              <span className="font-mono">{d.order.orderNumber}</span>
                            )}
                            <span className="block text-xs text-muted-foreground">{orderStatusLabel(d.order.status)}</span>
                          </TableCell>
                          <TableCell>
                            <StatusPill status={d.status} label={deliveryStatusLabel(d)} />
                            <span className="mt-1 block text-xs text-muted-foreground">{deliveryWay(d.mode)}</span>
                          </TableCell>
                          <TableCell className="text-sm whitespace-nowrap">
                            {d.rider ? <TextLink href={`/admin/riders/${d.rider.id}`} peek={{ kind: "rider", id: d.rider.id }}>{d.rider.name ?? "Delivery person"}</TextLink> : "—"}
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap tabular-nums">{inr(d.fee)}</TableCell>
                          <TableCell className="text-sm whitespace-nowrap text-muted-foreground">{dateTime(d.createdAt)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </Panel>
          )}

          {(tab === "overview" || tab === "money") && wallet && (
            <Panel
              title="Wallet"
              description="What Peace Nursery owes this shop, from its ledger."
              actions={<TextLink href={`/admin/finance?tab=ledger&outlet=${outlet.id}`}>Open the ledger</TextLink>}
            >
              <Facts
                items={[
                  ["Balance", inr(wallet.balance / 100)],
                  ["On hold", wallet.pending ? inr(wallet.pending / 100) : null],
                  ["Asked for", wallet.requested ? inr(wallet.requested / 100) : null],
                  ["Withdrawable", inr(wallet.withdrawable / 100)],
                ]}
              />
            </Panel>
          )}

          {tab === "overview" && canSeeFinance && <TopProductsPanel outletId={outlet.id} href={(p) => `/admin/products/${p.id}?tab=sales`} />}
          {tab === "overview" && canSeeOrders && (
            <div className="grid gap-4 md:grid-cols-2">
              <BusyTimesPanels outletId={outlet.id} />
            </div>
          )}

          {tab === "money" && (
            <Panel
              title="Withdrawals"
              description="The latest 20 this shop asked for."
              actions={<TextLink href="/admin/finance?tab=payouts">Payouts</TextLink>}
              bodyClassName="p-0"
            >
              {withdrawals.length === 0 ? (
                <EmptyRow message="No withdrawals asked for" />
              ) : (
                <ul className="divide-y text-sm">
                  {withdrawals.map((w) => (
                    <li key={w.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
                      <span className="min-w-0">
                        <span className="font-medium tabular-nums">{inr(w.amount / 100)}</span>
                        <span className="block text-xs text-muted-foreground">
                          Asked {dateTime(w.createdAt)}
                          {w.decidedAt && w.status !== "REQUESTED" && ` · ${(WITHDRAWAL_STATUS_LABELS[w.status] ?? w.status).toLowerCase()} ${dateTime(w.decidedAt)}`}
                          {w.adminNote && ` · ${w.adminNote}`}
                        </span>
                      </span>
                      <StatusPill status={w.status} label={WITHDRAWAL_STATUS_LABELS[w.status]} />
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}

          {tab === "team" && (
            <Panel title="Team" bodyClassName={people.length ? "px-2 pb-3" : "p-0"}>
              {people.length === 0 ? (
                <EmptyRow message="No one on the team yet" />
              ) : (
                <ul className="space-y-0.5 text-sm">
                  {people.map(({ user, roles, since }) => {
                    const href = riders.has(user.id)
                      ? `/admin/riders/${user.id}`
                      : canSeeUsers
                        ? `/admin/customers/${user.id}`
                        : null;
                    const label = user.name ?? user.email ?? "No name given";
                    return (
                      <li key={user.id} className="px-3 py-2">
                        {href ? (
                          <TextLink href={href} peek={riders.has(user.id) ? undefined : { kind: "customer", id: user.id }}>
                            {label}
                          </TextLink>
                        ) : (
                          <span className="font-medium">{label}</span>
                        )}
                        <span className="block text-xs text-muted-foreground">
                          {roles.join(", ")}
                          {user.phone && ` · ${user.phone}`} · since {formatDate(since)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
          )}

          {isActivity && <RecordActivity items={activity} pathname={`/admin/outlets/${outlet.id}`} searchParams={searchParams} />}
        </div>

        <div className="min-w-0 space-y-4">
          <Panel title="Details">
            <Facts
              items={[
                ["Legal name", outlet.legalName],
                ["GSTIN", outlet.gstin],
                ["Phone", outlet.phone],
                ["Email", outlet.email],
                [
                  "Address",
                  `${outlet.addressLine1}${outlet.addressLine2 ? `, ${outlet.addressLine2}` : ""}, ${outlet.city}, ${outlet.state} ${outlet.pincode}`,
                ],
                ["Open", `${outlet.openHour}:00–${outlet.closeHour}:00 IST${outlet.prepDays ? ` · ${outlet.prepDays} days to prepare` : ""}`],
                ["Cash on delivery", outlet.codEnabled ? "Takes it" : "Doesn't take it"],
                ["Joined", dateTime(outlet.createdAt)],
              ]}
            />
          </Panel>
        </div>
      </div>
    </>
  );
}
