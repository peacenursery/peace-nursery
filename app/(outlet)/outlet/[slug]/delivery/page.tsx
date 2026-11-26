export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { AreaRequestForm, CodSwitch, DeliveryFeesForm } from "@/components/outlet/delivery-forms";
import { AreasMapPanel } from "@/components/shared/areas-map-loader";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { pageSlice } from "@/lib/validation";

const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

type AreaPayload = { name?: string };

export default async function OutletDeliveryPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const search = (await props.searchParams) ?? {};
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_delivery", "update")) notFound();
  const outletId = access.outlet.id;
  const requestsAt = pageSlice(search.requestsPage, 10);

  const [areas, requests, requestCount, rules, outlet] = await Promise.all([
    prisma.serviceArea.findMany({ where: { outletId }, orderBy: { createdAt: "asc" } }),
    prisma.changeRequest.findMany({
      where: { outletId, kind: "SERVICE_AREA" },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: requestsAt.skip,
      take: requestsAt.take,
    }),
    prisma.changeRequest.count({ where: { outletId, kind: "SERVICE_AREA" } }),
    prisma.commerceRule.findMany({
      where: {
        type: "DELIVERY_RULE",
        status: "ACTIVE",
        scopes: { some: { scopeType: "OUTLET", scopeId: outletId } },
      },
      select: { actions: true, conditions: true },
    }),
    prisma.outlet.findUniqueOrThrow({ where: { id: outletId }, select: { codEnabled: true, latitude: true, longitude: true } }),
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
        description="Where your own riders deliver, and what you charge. Areas decide which customers see you, so new ones and changes wait for our approval. Fees are yours to set."
      />

      <Panel title="Delivery fee">
        <DeliveryFeesForm slug={slug} fee={fee} freeAbove={freeAbove} />
      </Panel>

      <Panel
        title="Cash on delivery"
        description="Offered to customers only where Peace Nursery runs COD in your city, on orders up to ₹3,000. Your riders hand the cash in to you."
      >
        <CodSwitch slug={slug} enabled={outlet.codEnabled} />
      </Panel>

      {/* The areas, drawn. Needs the nursery's own location to centre on. */}
      {areas.length > 0 && outlet.latitude != null && outlet.longitude != null && (
        <Panel title="On the map" description="Where your riders deliver. Hover an area to see its name.">
          <AreasMapPanel centre={{ lat: outlet.latitude, lng: outlet.longitude }} outletName={access.outlet.name} areas={areas} />
        </Panel>
      )}

      <Panel title="Your delivery areas" bodyClassName="p-0">
        {areas.length === 0 ? (
          <EmptyRow message="No delivery areas yet" hint="Ask for your first one below." />
        ) : (
          <ul className="divide-y">
            {areas.map((area) => (
              <li key={area.id}>
                {/* Same row-opens-its-form shape as Platform listings. */}
                <details className="group">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 hover:bg-muted/40">
                    <span className="min-w-0 space-y-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{area.name}</span>
                        <StatusPill status={area.isActive ? "ACTIVE" : "PAUSED"} />
                      </span>
                      <span className="block text-sm text-muted-foreground">
                        {area.pincodes.length > 0 ? area.pincodes.join(", ") : "No listed pincodes"}
                        {area.radiusKm ? ` · within ${area.radiusKm} km` : ""} · delivers in {area.etaDaysMin}–
                        {area.etaDaysMax} days
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-primary">
                      Change
                      <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
                    </span>
                  </summary>
                  <div className="px-5 pb-5">
                    <AreaRequestForm slug={slug} area={area} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Ask for a new area">
        <AreaRequestForm slug={slug} />
      </Panel>

      {requestCount > 0 && (
        <Panel title="Your requests" bodyClassName="p-0">
          <ul className="divide-y">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm">
                <span className="font-medium">{(r.payload as AreaPayload).name ?? "Area"}</span>
                <StatusPill status={r.status} />
                <span className="text-muted-foreground">{date.format(r.createdAt)}</span>
                {r.reviewNote && <span className="text-muted-foreground">— {r.reviewNote}</span>}
              </li>
            ))}
          </ul>
          <AdminPagination
            page={requestsAt.page}
            totalPages={requestsAt.pages(requestCount)}
            total={requestCount}
            pathname={`/outlet/${slug}/delivery`}
            searchParams={search}
            param="requestsPage"
            noun={["request", "requests"]}
          />
        </Panel>
      )}
    </>
  );
}
