export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/admin/status-pill";
import { AreaRequestForm, CodSwitch, DeliveryFeesForm } from "@/components/outlet/delivery-forms";

type AreaPayload = { name?: string };

export default async function OutletDeliveryPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_delivery", "update")) notFound();
  const outletId = access.outlet.id;

  const [areas, requests, rules, outlet] = await Promise.all([
    prisma.serviceArea.findMany({ where: { outletId }, orderBy: { createdAt: "asc" } }),
    prisma.changeRequest.findMany({
      where: { outletId, kind: "SERVICE_AREA" },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    prisma.commerceRule.findMany({
      where: {
        type: "DELIVERY_RULE",
        status: "ACTIVE",
        scopes: { some: { scopeType: "OUTLET", scopeId: outletId } },
      },
      select: { actions: true, conditions: true },
    }),
    prisma.outlet.findUniqueOrThrow({ where: { id: outletId }, select: { codEnabled: true } }),
  ]);

  const feeRule = rules.find((r) => (r.actions as { type?: string })?.type === "SET_DELIVERY_FEE");
  const freeRule = rules.find((r) => (r.actions as { type?: string })?.type === "FREE_DELIVERY");
  const fee = feeRule ? Number((feeRule.actions as { value?: number }).value ?? 0) : null;
  // cart.subtotal conditions are stored in paise.
  const freeAbovePaise = (freeRule?.conditions as { rules?: Array<{ value?: number }> } | null)?.rules?.[0]?.value;
  const freeAbove = typeof freeAbovePaise === "number" ? freeAbovePaise / 100 : null;

  return (
    <>
      <PageHeader
        title="Delivery"
        description="Where you deliver with your own people, and what you charge. Areas decide which customers can see you, so new areas and changes wait for our approval; your fees are yours to set."
      />

      <Panel title="Delivery fee" bodyClassName="p-5">
        <DeliveryFeesForm slug={slug} fee={fee} freeAbove={freeAbove} />
      </Panel>

      <Panel
        title="Cash on delivery"
        description="Offered to customers only where Peace Nursery runs COD in your city, on orders up to ₹3,000. Your riders hand the cash in to you."
        bodyClassName="p-5"
      >
        <CodSwitch slug={slug} enabled={outlet.codEnabled} />
      </Panel>

      <Panel title="Your delivery areas" bodyClassName="p-0">
        {areas.length === 0 ? (
          <EmptyRow message="No delivery areas yet" hint="Ask for your first one below." />
        ) : (
          <ul className="divide-y">
            {areas.map((area) => (
              <li key={area.id} className="space-y-2 p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{area.name}</p>
                  <StatusPill status={area.isActive ? "ACTIVE" : "PAUSED"} />
                </div>
                <p className="text-sm text-muted-foreground">
                  {area.pincodes.length > 0 ? area.pincodes.join(", ") : "No listed pincodes"}
                  {area.radiusKm ? ` · within ${area.radiusKm} km` : ""} · delivers in {area.etaDaysMin}–
                  {area.etaDaysMax} days
                </p>
                <details>
                  <summary className="cursor-pointer text-sm text-primary">Ask to change this area</summary>
                  <div className="mt-3">
                    <AreaRequestForm slug={slug} area={area} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Ask for a new area" bodyClassName="p-5">
        <AreaRequestForm slug={slug} />
      </Panel>

      {requests.length > 0 && (
        <Panel title="Your requests" bodyClassName="p-0">
          <ul className="divide-y">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 p-4 text-sm">
                <span className="font-medium">{(r.payload as AreaPayload).name ?? "Area"}</span>
                <StatusPill status={r.status} />
                <span className="text-muted-foreground">{r.createdAt.toLocaleDateString("en-IN")}</span>
                {r.reviewNote && <span className="text-muted-foreground">— {r.reviewNote}</span>}
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
