export const dynamic = "force-dynamic";

import { MapPin, Phone, Store } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { codDuePaise } from "@/lib/deliveries";
import { RIDER_ROLE } from "@/lib/outlet-guard";
import { daysAgo } from "@/lib/outlet-products";
import { DELIVERY_STATUS_LABELS } from "@/lib/constants";
import { EmptyRow, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/admin/status-pill";
import { RiderActions } from "@/components/rider/rider-actions";

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;

function mapsLink(a: { latitude: number | null; longitude: number | null; addressLine1: string; city: string; pincode: string }) {
  const destination =
    a.latitude !== null && a.longitude !== null ? `${a.latitude},${a.longitude}` : `${a.addressLine1}, ${a.city} ${a.pincode}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

/**
 * Today's run: pick up at the outlet, drop at the door, OTP, cash. Only
 * deliveries the outlet gave this rider; the customer's contact shows only
 * while the drop is open.
 */
export default async function RiderPage() {
  const session = await auth();
  const riderId = session!.user!.id!;

  const [run, history, cash] = await Promise.all([
    prisma.delivery.findMany({
      // Only while they still ride for that outlet: a removed rider loses the addresses.
      where: {
        riderId,
        status: { in: ["READY", "OUT_FOR_DELIVERY", "DELIVERY_FAILED"] },
        outlet: { memberships: { some: { userId: riderId, role: RIDER_ROLE } } },
      },
      include: {
        outlet: { select: { name: true, phone: true, addressLine1: true, city: true, pincode: true, latitude: true, longitude: true } },
        items: { where: { cancelledAt: null }, select: { id: true, name: true, quantity: true } },
        order: {
          select: {
            orderNumber: true,
            notes: true,
            address: {
              select: {
                name: true,
                phone: true,
                addressLine1: true,
                addressLine2: true,
                landmark: true,
                city: true,
                pincode: true,
                latitude: true,
                longitude: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.delivery.findMany({
      where: { riderId, status: "DELIVERED", deliveredAt: { gt: daysAgo(14) } },
      select: {
        id: true,
        deliveredAt: true,
        order: { select: { orderNumber: true } },
        cashCollection: { select: { amount: true, mode: true } },
      },
      orderBy: { deliveredAt: "desc" },
      take: 30,
    }),
    prisma.cashCollection.findMany({
      where: { riderId, mode: "CASH", depositedAt: null },
      select: { amount: true, outlet: { select: { name: true } } },
    }),
  ]);
  const due = new Map(await Promise.all(run.map(async (d) => [d.id, await codDuePaise(d.id)] as const)));
  const inHand = new Map<string, number>();
  for (const c of cash) inHand.set(c.outlet.name, (inHand.get(c.outlet.name) ?? 0) + Math.round(Number(c.amount) * 100));

  return (
    <>
      <div>
        <h1 className="text-xl font-semibold">Today&apos;s run</h1>
        <p className="text-sm text-muted-foreground">
          {run.length === 0 ? "Nothing to deliver right now." : `${run.length} to deliver`}
        </p>
      </div>

      {inHand.size > 0 && (
        <Panel title="Cash in hand" description="Hand this in at the nursery; they confirm it." bodyClassName="p-4">
          <ul className="space-y-1 text-sm">
            {[...inHand].map(([outlet, paise]) => (
              <li key={outlet} className="flex justify-between">
                <span>{outlet}</span>
                <span className="font-semibold">{rupees(paise)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {run.map((d) => {
        const a = d.order.address;
        const cod = due.get(d.id) ?? 0;
        return (
          <section key={d.id} className="pn-card space-y-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <p className="font-semibold">{d.order.orderNumber}</p>
              <StatusPill status={d.status} label={DELIVERY_STATUS_LABELS[d.status]} />
            </div>

            {d.outlet && d.status === "READY" && (
              <p className="flex gap-2 text-sm">
                <Store className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  Pick up at {d.outlet.name}, {d.outlet.addressLine1}
                  {d.outlet.phone && (
                    <a className="ml-2 text-primary underline" href={`tel:${d.outlet.phone}`}>
                      Call
                    </a>
                  )}
                </span>
              </p>
            )}

            {a && (
              <div className="space-y-1 text-sm">
                <p className="flex gap-2">
                  <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    <span className="font-medium">{a.name}</span>, {a.addressLine1}
                    {a.addressLine2 ? `, ${a.addressLine2}` : ""}
                    {a.landmark ? ` (near ${a.landmark})` : ""}, {a.city} {a.pincode}
                  </span>
                </p>
                <div className="flex gap-4 pl-6">
                  <a className="flex items-center gap-1 text-primary underline" href={`tel:${a.phone}`}>
                    <Phone className="size-3.5" aria-hidden />
                    Call {a.phone}
                  </a>
                  <a className="text-primary underline" href={mapsLink(a)} target="_blank" rel="noreferrer">
                    Directions
                  </a>
                </div>
                {d.order.notes && <p className="pl-6 text-muted-foreground">Note: {d.order.notes}</p>}
              </div>
            )}

            <ul className="text-sm">
              {d.items.map((i) => (
                <li key={i.id}>
                  {i.quantity} × {i.name}
                </li>
              ))}
            </ul>

            {cod > 0 && <p className="text-sm font-semibold">Collect {rupees(cod)} (cash on delivery)</p>}
            {d.status === "DELIVERY_FAILED" && (
              <p className="text-sm text-pn-warning">Failed: {d.failReason}. Take it back to the nursery.</p>
            )}

            <RiderActions deliveryId={d.id} status={d.status} codDue={cod} codLinkUrl={d.codLinkUrl} />
          </section>
        );
      })}

      <Panel title="Delivered in the last 14 days" bodyClassName="p-0">
        {history.length === 0 ? (
          <EmptyRow message="Nothing yet" />
        ) : (
          <ul className="divide-y text-sm">
            {history.map((h) => (
              <li key={h.id} className="flex justify-between gap-3 p-3">
                <span>
                  {h.order.orderNumber}
                  <span className="text-muted-foreground">
                    {" "}
                    · {h.deliveredAt?.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}
                  </span>
                </span>
                {h.cashCollection && (
                  <span>
                    {rupees(Math.round(Number(h.cashCollection.amount) * 100))} {h.cashCollection.mode === "UPI" ? "UPI" : "cash"}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
