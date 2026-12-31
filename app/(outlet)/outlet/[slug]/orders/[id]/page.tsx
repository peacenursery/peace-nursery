export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { outletCan, outletRiders, requireOutletPage } from "@/lib/outlet-guard";
import { PageHeader, Panel } from "@/components/admin/page-header";
import { deliveryWay } from "@/lib/constants";
import { OUTLET_DELIVERY_INCLUDE, OutletDeliveryCard } from "@/components/outlet/delivery-card";

const stamp = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/** One order as this outlet handles it: everything on it and every step, in one place. */
export default async function OutletOrderPage(props: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await props.params;
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_order", "read")) notFound();

  const d = await prisma.delivery.findFirst({
    where: { id, outletId: access.outlet.id },
    include: OUTLET_DELIVERY_INCLUDE,
  });
  if (!d) notFound();
  const riders = (await outletRiders(access.outlet.id)).map((r) => ({ id: r.id, label: r.name ?? r.email ?? r.phone ?? "Delivery person" }));
  const facts: Array<[string, string]> = [
    ["Placed", stamp.format(d.order.createdAt)],
    ...(d.mode === "PICKUP" ? [] : ([["Offered to you", stamp.format(d.createdAt)]] as Array<[string, string]>)),
    ...(d.acceptedAt ? ([[d.mode === "PICKUP" ? "Paid" : "Accepted", stamp.format(d.acceptedAt)]] as Array<[string, string]>) : []),
    ...(d.deliveredAt ? ([[d.mode === "PICKUP" ? "Collected" : "Delivered", stamp.format(d.deliveredAt)]] as Array<[string, string]>) : []),
    ["Way", d.mode === "LOCAL" ? "Your delivery people" : deliveryWay(d.mode)],
  ];

  return (
    <>
      <PageHeader
        title={d.order.orderNumber}
        description="Everything on this order and its next step."
        back={{ href: `/outlet/${slug}/orders`, label: "Orders" }}
      />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
        <Panel bodyClassName="p-0">
          <ul>
            <OutletDeliveryCard
              d={d}
              slug={slug}
              riders={riders}
              canAccept={outletCan(access, "outlet_order", "accept") && !access.viewer}
              canUpdate={outletCan(access, "outlet_order", "update") && !access.viewer}
            />
          </ul>
        </Panel>
        <Panel title="Timeline" bodyClassName="p-0">
          <dl className="divide-y text-sm">
            {facts.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 px-5 py-3">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="text-right tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
    </>
  );
}
