export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, Ban, Boxes, Eye, History, LayoutList, MapPinned, ScrollText, TriangleAlert, Truck, Users, Wallet } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { can, requirePermissionOrRedirect } from "@/lib/auth-guard";
import { idSchema, safeEnum } from "@/lib/validation";
import { RIDER_ROLE } from "@/lib/outlet-guard";
import { walletSummary } from "@/lib/settlement";
import { DELIVERY_STATUS_LABELS, LEDGER_KIND_LABELS, orderStatusLabel } from "@/lib/constants";
import { actorNames, auditFor, deliveryActivity, newestFirst, type Activity } from "@/lib/admin/activity";
import { ActivityTimeline, DetailTabs, Facts, TextLink, dateTime, inr } from "@/components/admin/detail-blocks";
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
  const [team, riderRows, low, out, wallet, deliveryCount, deliveries, ledger, withdrawals, changes, ownProducts, listings] = await Promise.all([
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
    tab === "team" || tab === "areas" || tab === "money"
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
    canSeeFinance && isActivity
      ? prisma.outletLedgerEntry.findMany({
          where: at,
          orderBy: { createdAt: "desc" },
          take: 80,
          select: {
            id: true,
            kind: true,
            amount: true,
            deliveryId: true,
            note: true,
            createdAt: true,
            delivery: { select: { order: { select: { id: true, orderNumber: true } } } },
          },
        })
      : [],
    canSeeFinance && (isActivity || tab === "money")
      ? prisma.withdrawalRequest.findMany({ where: at, orderBy: { createdAt: "desc" }, take: 20 })
      : [],
    isActivity ? prisma.changeRequest.findMany({ where: at, orderBy: { createdAt: "desc" }, take: 20 }) : none,
    !isActivity
      ? none
      : prisma.product.findMany({
          where: { ownerOutletId: outlet.id },
          orderBy: { updatedAt: "desc" },
          take: 100,
          select: { id: true, name: true },
        }),
    !isActivity
      ? none
      : prisma.inventory.findMany({
          where: at,
          orderBy: { updatedAt: "desc" },
          take: 200,
          select: { id: true, variant: { select: { name: true, product: { select: { name: true } } } } },
        }),
  ]);
  const riders = new Set(riderRows.map((r) => r.userId));
  const people = [...new Map(team.map((m) => [m.user.id, m.user])).values()].map((user) => ({
    user,
    roles: team.filter((m) => m.user.id === user.id).map((m) => m.role.name.replace(/^Outlet /, "")),
    since: team.find((m) => m.user.id === user.id)!.createdAt,
  }));

  // Withdrawals, ledger moves and change-request decisions come from their own
  // tables, with amounts and reasons; their audit rows would only repeat them.
  const audits = (
    isActivity
      ? await auditFor([outlet.id, ...deliveries.map((d) => d.id), ...ownProducts.map((p) => p.id), ...listings.map((l) => l.id)])
      : []
  ).filter((a) => !/^(WITHDRAWAL_|LEDGER_)/.test(a.action));
  const context = new Map<string, string>([
    ...ownProducts.map((p) => [p.id, `for ${p.name}`] as const),
    ...listings.map((l) => [l.id, `for ${l.variant.product.name} (${l.variant.name})`] as const),
  ]);
  const name = await actorNames(
    isActivity
      ? [
          ...audits.map((a) => a.actor),
          ...withdrawals.flatMap((w) => [w.requestedBy, w.decidedBy]),
          ...changes.flatMap((c) => [c.requestedBy, c.reviewedBy]),
        ]
      : []
  );
  const orderHref = (oid: string) => (canSeeOrders ? `/admin/orders/${oid}` : undefined);

  // One wallet row per delivered order (its lines summed); the rest as they are.
  const ledgerGroups = new Map<string, typeof ledger>();
  for (const e of ledger) {
    const key = e.deliveryId && !["WITHDRAWAL", "ADJUSTMENT"].includes(e.kind) ? e.deliveryId : e.id;
    ledgerGroups.set(key, [...(ledgerGroups.get(key) ?? []), e]);
  }
  const signed = (paise: number) => `${paise < 0 ? "−" : "+"}${inr(Math.abs(paise) / 100)}`;

  const activity: Activity[] = newestFirst([
    {
      id: "created",
      at: outlet.createdAt,
      kind: "approval",
      who: outlet.name,
      what: outlet.type === "OWN" ? "was added" : "applied to sell on Peace Nursery",
    },
    ...deliveryActivity({
      deliveries,
      audits,
      name,
      label: (d) => d.order.orderNumber,
      href: (d) => orderHref(d.order.id) ?? "",
      context,
    }).map((a) => (a.href ? a : { ...a, href: undefined })),
    ...[...ledgerGroups.values()].map((entries) => {
      const first = entries[entries.length - 1];
      const net = entries.reduce((s, e) => s + e.amount, 0);
      const order = first.delivery?.order;
      return {
        id: `l-${first.id}`,
        at: first.createdAt,
        kind: "money" as const,
        who: "Wallet",
        what: order
          ? `${signed(net)} for ${order.orderNumber}`
          : `${signed(net)} · ${(LEDGER_KIND_LABELS[first.kind] ?? first.kind).toLowerCase()}${first.note ? `: ${first.note}` : ""}`,
        href: order ? orderHref(order.id) : undefined,
      };
    }),
    ...withdrawals.flatMap((w) => [
      {
        id: `w-${w.id}`,
        at: w.createdAt,
        kind: "money" as const,
        who: name(w.requestedBy),
        what: `asked to withdraw ${inr(w.amount / 100)}`,
        href: "/admin/finance?tab=payouts",
      },
      ...(w.decidedAt && w.status !== "REQUESTED"
        ? [
            {
              id: `wd-${w.id}`,
              at: w.decidedAt,
              kind: "money" as const,
              who: name(w.decidedBy),
              what: `${w.status === "PAID" ? "paid" : w.status === "REJECTED" ? "rejected" : "cancelled"} the ${inr(w.amount / 100)} withdrawal${w.adminNote ? `: ${w.adminNote}` : ""}`,
              href: "/admin/finance?tab=payouts",
            },
          ]
        : []),
    ]),
    ...changes.flatMap((c) => {
      const what = c.kind === "SERVICE_AREA" ? "a delivery area change" : "a product edit";
      return [
        {
          id: `cr-${c.id}`,
          at: c.createdAt,
          kind: "approval" as const,
          who: name(c.requestedBy),
          what: `asked for ${what}`,
          href: "/admin/approvals",
        },
        ...(c.reviewedAt
          ? [
              {
                id: `cv-${c.id}`,
                at: c.reviewedAt,
                kind: "approval" as const,
                who: name(c.reviewedBy),
                what: `${c.status === "APPROVED" ? "approved" : "rejected"} ${what}${c.reviewNote ? `: ${c.reviewNote}` : ""}`,
                href: "/admin/approvals",
              },
            ]
          : []),
      ];
    }),
  ]);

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
        back={{ href: "/admin/outlets", label: "Outlets" }}
        description={`${outlet.type === "OWN" ? "Own outlet" : "Partner nursery"} · ${outlet.addressLine1}, ${outlet.city} ${outlet.pincode} · ${_count.inventory} stock lines · ${_count.products} own products`}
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
                View as outlet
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
          hint={`${riders.size} ${riders.size === 1 ? "rider" : "riders"}`}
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
              description="Where this outlet delivers with its own delivery people. A pincode in any active area sees this outlet's products."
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
                      ? "This outlet ships by courier only."
                      : "Customers won't see this outlet until it has one."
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
              description={tab === "overview" ? undefined : "The latest 30 given to this outlet."}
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
                            <StatusPill status={d.status} label={DELIVERY_STATUS_LABELS[d.status]} />
                            <span className="mt-1 block text-xs text-muted-foreground">{d.mode === "COURIER" ? "Courier" : "Local"}</span>
                          </TableCell>
                          <TableCell className="text-sm whitespace-nowrap">
                            {d.rider ? <TextLink href={`/admin/riders/${d.rider.id}`}>{d.rider.name ?? "Delivery person"}</TextLink> : "—"}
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
              description="What Peace Nursery owes this outlet, from its ledger."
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

          {tab === "money" && (
            <Panel
              title="Withdrawals"
              description="The latest 20 this outlet asked for."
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
                          {w.decidedAt && w.status !== "REQUESTED" && ` · ${w.status.toLowerCase()} ${dateTime(w.decidedAt)}`}
                          {w.adminNote && ` · ${w.adminNote}`}
                        </span>
                      </span>
                      <StatusPill status={w.status} />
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

          {tab === "activity" && <ActivityTimeline items={activity} />}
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
