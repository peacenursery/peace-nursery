export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { can, requirePermissionOrRedirect } from "@/lib/auth-guard";
import { resolveCoverage } from "@/lib/coverage";
import { expireDeliveryDeadlines } from "@/lib/deliveries";
import { DELIVERY_STATUS_LABELS, OPEN_DELIVERY_STATUSES } from "@/lib/constants";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { DeliveryOverride } from "@/components/admin/delivery-override";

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
export default async function DeliveriesPage() {
  await requirePermissionOrRedirect("order", "read");
  await expireDeliveryDeadlines().catch((error) => console.error("[deliveries] deadline sweep failed", error));
  const [canReassign, canCancel] = await Promise.all([can("order", "reassign"), can("order", "cancel")]);

  const include = {
    outlet: { select: { name: true } },
    items: { where: { cancelledAt: null }, select: { id: true, name: true, quantity: true, kind: true } },
    order: {
      select: {
        id: true,
        orderNumber: true,
        address: { select: { pincode: true, latitude: true, longitude: true } },
      },
    },
  } as const;

  const [held, offered, live, refunds, cash] = await Promise.all([
    prisma.delivery.findMany({ where: { status: "ON_HOLD" }, include, orderBy: { holdExpiresAt: "asc" } }),
    prisma.delivery.findMany({ where: { status: "OFFERED" }, include, orderBy: { offerExpiresAt: "asc" } }),
    prisma.delivery.findMany({
      where: { status: { in: OPEN_DELIVERY_STATUSES.filter((s) => s !== "OFFERED") } },
      include,
      orderBy: { createdAt: "asc" },
      take: 50,
    }),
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
  ]);
  const cashOutlets = new Map(
    (
      await prisma.outlet.findMany({ where: { id: { in: cash.map((c) => c.outletId) } }, select: { id: true, name: true } })
    ).map((o) => [o.id, o.name])
  );

  // Who could take each delivery that may move: outlets reaching its address.
  const movable = [...held, ...offered, ...live.filter((d) => ["ACCEPTED", "PREPARING", "READY"].includes(d.status))];
  const options = new Map<string, Array<{ id: string; label: string }>>();
  for (const d of movable) {
    const a = d.order.address;
    if (!a) continue;
    const coverage = await resolveCoverage(a.pincode, a.latitude ?? undefined, a.longitude ?? undefined);
    options.set(d.id, [
      ...coverage.local.filter((o) => o.id !== d.outletId).map((o) => ({ id: o.id, label: `${o.name} (local)` })),
      ...coverage.courier
        .filter((o) => o.id !== d.outletId && !coverage.local.some((l) => l.id === o.id))
        .map((o) => ({ id: o.id, label: `${o.name} (courier)` })),
    ]);
  }

  const row = (d: (typeof held)[number], note?: string) => (
    <li key={d.id} className="space-y-2 px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-medium">
            {d.order.orderNumber}
            <span className="text-sm font-normal text-muted-foreground">
              {" "}
              · {d.outlet?.name ?? "No outlet"} · {d.mode === "COURIER" ? "courier" : "local"} · {d.order.address?.pincode}
            </span>
          </p>
          {note && <p className="text-sm text-muted-foreground">{note}</p>}
        </div>
        <StatusPill status={d.status} label={DELIVERY_STATUS_LABELS[d.status]} />
      </div>
      <ul className="text-sm">
        {d.items.map((i) => (
          <li key={i.id}>
            {i.quantity} × {i.name}
            {i.kind === "OUTLET" && <span className="text-muted-foreground"> (outlet product)</span>}
          </li>
        ))}
      </ul>
      {(options.has(d.id) || canCancel) && (
        <DeliveryOverride
          deliveryId={d.id}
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
        description="One delivery per outlet per order. What no outlet accepts in time waits here, then is cancelled and refunded."
      />

      <Panel title={`Nobody could take these (${held.length})`} bodyClassName="p-0">
        {held.length === 0 ? (
          <EmptyRow message="Nothing on hold" />
        ) : (
          <ul className="divide-y">
            {held.map((d) =>
              row(d, d.holdExpiresAt ? `Cancelled and refunded automatically at ${time.format(d.holdExpiresAt)}` : undefined)
            )}
          </ul>
        )}
      </Panel>

      <Panel title={`Waiting for an outlet to accept (${offered.length})`} bodyClassName="p-0">
        {offered.length === 0 ? (
          <EmptyRow message="No open offers" />
        ) : (
          <ul className="divide-y">
            {offered.map((d) => row(d, d.offerExpiresAt ? `Moves on at ${time.format(d.offerExpiresAt)}` : undefined))}
          </ul>
        )}
      </Panel>

      <Panel title={`On their way (${live.length})`} bodyClassName="p-0">
        {live.length === 0 ? (
          <EmptyRow message="Nothing in progress" />
        ) : (
          <ul className="divide-y">
            {live.map((d) => row(d, d.status === "DELIVERY_FAILED" ? `Attempt failed: ${d.failReason}` : undefined))}
          </ul>
        )}
      </Panel>

      {cash.length > 0 && (
        <Panel
          title="Cash on delivery not handed in"
          description="Collected by riders and not yet confirmed by their outlet."
          bodyClassName="p-0"
        >
          <ul className="divide-y">
            {cash.map((c) => (
              <li key={c.outletId} className="flex flex-wrap justify-between gap-3 px-5 py-4 text-sm">
                <span className="font-medium">{cashOutlets.get(c.outletId) ?? c.outletId}</span>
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
          description="The gateway refused these or they were paid another way. Refund from the Razorpay dashboard and note it on the order."
          bodyClassName="p-0"
        >
          <ul className="divide-y">
            {refunds.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm">
                <span>
                  <span className="font-medium">{r.order.orderNumber}</span> · ₹{Number(r.amount).toLocaleString("en-IN")} ·{" "}
                  {r.reason}
                  {r.error && <span className="block text-muted-foreground">{r.error}</span>}
                </span>
                <StatusPill status={r.status} />
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
