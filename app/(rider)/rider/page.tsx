export const dynamic = "force-dynamic";

import Link from "next/link";
import { ArrowRight, Banknote, Bike, Navigation, Phone, StickyNote, Store } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { PageHeader, StatTile } from "@/components/admin/page-header";
import { StartDropButton } from "@/components/rider/start-drop-button";
import { DeliveryStatus, DropNumber, MoneyBadge, chip, sheet } from "@/components/rider/delivery-bits";
import { isPacking, loadRun, mapsLink, paidBy, paise, rupees, type RunDelivery } from "@/lib/rider-run";

/**
 * Today: the open drops as cards, each with its next step on it — call,
 * route, and "Picked up" or "Hand over" — so a drop needs one tap from here.
 * Past deliveries live on the Deliveries tab.
 */
export default async function RiderTodayPage() {
  const session = await auth();
  const riderId = session!.user!.id!;
  const [run, held] = await Promise.all([
    loadRun(riderId),
    prisma.cashCollection.findMany({ where: { riderId, mode: "CASH", depositedAt: null }, select: { amount: true } }),
  ]);
  const drops = run.run;
  const count = (...s: string[]) => drops.filter((d) => s.includes(d.status)).length;
  const toCollect = [...run.due.values()].reduce((a, b) => a + b, 0);
  const inHand = held.reduce((s, c) => s + paise(c.amount), 0);
  const first = session!.user!.name?.split(" ")[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={first ? `Hello, ${first}` : "Today"}
        description={
          drops.length === 0
            ? "Nothing to deliver right now. New drops show up here as soon as a nursery assigns them."
            : `${drops.length} ${drops.length === 1 ? "delivery" : "deliveries"} with you${toCollect > 0 ? `, ${rupees(toCollect)} to collect at the door` : ", all prepaid"}.`
        }
      />

      <section aria-label="Summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="On the way" value={count("OUT_FOR_DELIVERY")} icon={<Bike aria-hidden />} href="/rider/deliveries?view=onway" />
        <StatTile label="To pick up" value={count("READY")} icon={<Store aria-hidden />} href="/rider/deliveries?view=pickup" />
        <StatTile
          label="Cash to collect"
          value={rupees(toCollect)}
          icon={<Banknote aria-hidden />}
          tone={toCollect > 0 ? "warning" : "default"}
        />
        <StatTile label="Cash in hand" value={rupees(inHand)} icon={<Banknote aria-hidden />} href="/rider/cash" hint={inHand > 0 ? "Hand in at the nursery" : undefined} />
      </section>

      <section aria-labelledby="today-title" className="space-y-3">
        <h2 id="today-title" className="text-lg font-semibold">
          Today’s deliveries <span className="font-normal text-pn-neutral-650 tabular-nums">· {drops.length}</span>
        </h2>
        {drops.length === 0 ? (
          <p className={cn(sheet, "p-6 text-center text-sm text-pn-neutral-650")}>You’re all caught up.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {drops.map((d) => (
              <TodayCard key={d.id} d={d} n={run.numberOf.get(d.id)!} cod={run.due.get(d.id) ?? 0} />
            ))}
          </ul>
        )}
      </section>

      <Link
        href="/rider/deliveries"
        className="flex min-h-11 items-center justify-between rounded-xl px-1 text-sm font-medium text-pn-green-700 hover:underline"
      >
        All your deliveries, past and present
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </div>
  );
}

const primary =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-pn-green-700 px-2 text-sm font-semibold text-pn-neutral-0 transition-colors hover:bg-pn-green-800 disabled:opacity-60";

/** One open drop: who, where, money, and its next step as a button. */
function TodayCard({ d, n, cod }: { d: RunDelivery; n: number; cod: number }) {
  const packing = isPacking(d.status);
  const a = packing ? null : d.order.address;
  const pickup = d.status === "READY";
  const items = d.items.reduce((s, i) => s + i.quantity, 0);
  const call = pickup ? d.outlet?.phone : a ? `+91${a.phone.replace(/\D/g, "").slice(-10)}` : undefined;
  const route = pickup ? d.outlet : a;

  return (
    <li className={cn(sheet, "flex flex-col")}>
      <div className="flex items-start gap-3 p-3 sm:p-4">
        <DropNumber n={n} muted={packing} />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{d.order.orderNumber}</span>
            <DeliveryStatus status={d.status} />
          </div>
          <p className="truncate text-sm text-pn-neutral-650">
            {pickup || packing || !a ? `${d.outlet?.name ?? "Nursery"} · ${items} items` : `${a.name} · ${a.city} ${a.pincode}`}
          </p>
          <MoneyBadge cod={cod} paidBy={paidBy(d)} className="px-2.5 py-1 text-xs" />
        </div>
      </div>
      {a && d.order.notes && (
        <p className="mx-3 mb-3 flex gap-2 rounded-xl bg-pn-cream p-2.5 text-sm sm:mx-4">
          <StickyNote className="mt-0.5 size-4 shrink-0" aria-hidden />
          {d.order.notes}
        </p>
      )}
      <div className="mt-auto grid grid-cols-3 gap-2 border-t border-pn-neutral-200 p-2.5 sm:p-3">
        {call ? (
          <a className={cn(chip, "text-sm")} href={`tel:${call}`}>
            <Phone className="size-4" aria-hidden />
            Call
          </a>
        ) : (
          <Link className={cn(chip, "text-sm")} href={`/rider/deliveries/${d.id}`}>
            Details
          </Link>
        )}
        {route ? (
          <a className={cn(chip, "text-sm")} href={mapsLink(route)} target="_blank" rel="noreferrer">
            <Navigation className="size-4" aria-hidden />
            Route
          </a>
        ) : (
          <span />
        )}
        {pickup ? (
          <StartDropButton deliveryId={d.id} className={primary} />
        ) : (
          <Link href={`/rider/deliveries/${d.id}`} className={primary}>
            {packing ? "Details" : "Hand over"}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        )}
      </div>
    </li>
  );
}
