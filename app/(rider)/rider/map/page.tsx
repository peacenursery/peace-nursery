export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { MapPinned } from "lucide-react";
import { auth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/admin/page-header";
import { RunMap } from "@/components/rider/run-map-loader";
import { DropRow, MoneyBadge, sheet } from "@/components/rider/delivery-bits";
import { isPacking, loadRun, mapPoints, paidBy } from "@/lib/rider-run";

export const metadata: Metadata = { title: "Map" };

/** The run on one map: numbered drops, the nurseries, and the stops in order below. */
export default async function RiderMapPage() {
  const session = await auth();
  const { run, due, numberOf } = await loadRun(session!.user!.id!);
  const { stops, nurseries } = mapPoints(run, numberOf);
  const onMap = run.filter((d) => !isPacking(d.status));
  const missing = onMap.length - stops.length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Map"
        description={
          onMap.length === 0
            ? "No packed drops yet. They appear here once a nursery marks them ready."
            : `${stops.length} ${stops.length === 1 ? "stop" : "stops"} on the map${missing > 0 ? `, ${missing} without a map pin (use the address)` : ""}. Tap a pin to open it.`
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className={sheet}>
          {stops.length + nurseries.length > 0 ? (
            <>
              <RunMap stops={stops} nurseries={nurseries} className="h-[55dvh] w-full lg:h-[calc(100dvh-16rem)]" />
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-xs text-pn-neutral-700">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-pn-green-700" aria-hidden />
                  On the way
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-[#8a8f8c]" aria-hidden />
                  To pick up
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-[#c9862b]" aria-hidden />
                  Nursery
                </span>
              </p>
            </>
          ) : (
            <div className="flex h-64 flex-col items-center justify-center gap-3 text-center">
              <span className="grid size-12 place-items-center rounded-2xl bg-pn-sage-100 text-pn-green-700">
                <MapPinned className="size-6" aria-hidden />
              </span>
              <p className="max-w-xs text-sm text-pn-neutral-650">Nothing to map right now.</p>
            </div>
          )}
        </div>

        {onMap.length > 0 && (
          <section aria-label="Stops in order" className={cn(sheet, "self-start")}>
            <h2 className="border-b border-pn-neutral-200 px-4 py-3 text-base font-semibold">Stops in order</h2>
            <ul className="divide-y divide-pn-neutral-200">
              {onMap.map((d) => (
                <DropRow
                  key={d.id}
                  id={d.id}
                  n={numberOf.get(d.id)}
                  orderNumber={d.order.orderNumber}
                  line={d.order.address ? `${d.order.address.name} · ${d.order.address.city}` : d.outlet?.name}
                  right={<MoneyBadge cod={due.get(d.id) ?? 0} paidBy={paidBy(d)} className="px-2.5 py-1 text-xs" />}
                />
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
