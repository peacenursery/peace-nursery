export const dynamic = "force-dynamic";

import Link from "next/link";
import { ArrowRight, CheckCircle2, Navigation, Phone, StickyNote } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { istDayStart } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { PageHeader, Panel } from "@/components/admin/page-header";
import { DailyBars, perDay } from "@/components/shared/charts";
import { ItemThumb } from "@/components/shared/item-thumb";
import { DropRow, MoneyBadge, sheet } from "@/components/rider/delivery-bits";
import { riderWeek } from "@/lib/order-insights";
import { STAGES, addressLine, dropName, itemCount, loadRun, mapsLink, paise, photoOf, rupees, telLink, type RunDelivery } from "@/lib/rider-run";

/**
 * Today: the next stop, big, with everything needed to ride there; then the
 * rest of the run in the order it's worked. Past deliveries live on the
 * Deliveries tab.
 */
export default async function RiderTodayPage() {
  const session = await auth();
  const riderId = session!.user!.id!;
  const [{ run, due, numberOf }, held, doneToday, week] = await Promise.all([
    loadRun(riderId),
    prisma.cashCollection.aggregate({ where: { riderId, mode: "CASH", depositedAt: null }, _sum: { amount: true } }),
    prisma.delivery.count({ where: { riderId, status: "DELIVERED", deliveredAt: { gte: istDayStart() } } }),
    riderWeek(riderId),
  ]);
  const toCollect = [...due.values()].reduce((a, b) => a + b, 0);
  const inHand = paise(held._sum.amount ?? 0);
  const first = session!.user!.name?.split(" ")[0];
  const next = run.find((d) => d.status === "OUT_FOR_DELIVERY" || d.status === "READY");
  const facts = [
    { label: "Done today", value: doneToday, href: "/rider/deliveries?view=done" },
    { label: "To collect", value: rupees(toCollect), href: "/rider/deliveries?pay=cod" },
    { label: "Cash with you", value: rupees(inHand), href: "/rider/cash" },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title={first ? `Hello, ${first}` : "Today"}
        description={run.length === 0 ? "Nothing to deliver right now. New ones show up here as soon as a shop gives them to you." : `${run.length} ${run.length === 1 ? "delivery" : "deliveries"} with you.`}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-2">
        <div className="space-y-3">
          {next ? (
            <NextStop d={next} n={numberOf.get(next.id)!} cod={due.get(next.id) ?? 0} />
          ) : (
            <div className={cn(sheet, "flex items-center gap-3 p-5")}>
              <CheckCircle2 className="size-6 shrink-0 text-pn-green-700" aria-hidden />
              <p className="text-[0.9375rem]">{run.length === 0 ? "You’re all caught up." : "Nothing to ride with yet."}</p>
            </div>
          )}
          <dl className="grid grid-cols-3 gap-2">
            {facts.map((f) => (
              <Link key={f.label} href={f.href} className="flex flex-col rounded-2xl bg-pn-ivory p-3.5 shadow-pn-xs transition-shadow hover:shadow-pn-sm">
                <dt className="text-[0.8125rem] text-pn-neutral-650">{f.label}</dt>
                <dd className="mt-auto pt-1 text-xl font-extrabold tracking-tight tabular-nums">{f.value}</dd>
              </Link>
            ))}
          </dl>
        </div>

        <div className="space-y-6">
          {STAGES.map((stage) => {
            const drops = run.filter((d) => d !== next && (stage.statuses as readonly string[]).includes(d.status));
            return (
              drops.length > 0 && (
                <section key={stage.key} aria-labelledby={`stage-${stage.key}`} className="space-y-3">
                  <div>
                    <h2 id={`stage-${stage.key}`} className="text-[1.0625rem] font-bold">
                      {stage.title} <span className="font-normal text-pn-neutral-650 tabular-nums">{drops.length}</span>
                    </h2>
                    <p className="text-sm text-pn-neutral-650">{stage.hint}</p>
                  </div>
                  <ul className="space-y-2.5">
                    {drops.map((d) => (
                      <DropRow key={d.id} d={d} n={numberOf.get(d.id)} cod={due.get(d.id) ?? 0} />
                    ))}
                  </ul>
                </section>
              )
            );
          })}
          <Link href="/rider/deliveries?view=every" className="inline-flex min-h-11 items-center gap-2 rounded-xl text-sm font-bold text-pn-green-700 hover:underline">
            All your deliveries
            <ArrowRight className="size-4" aria-hidden />
          </Link>
          {week.firstTryRate !== null && (
            <Panel
              title="Your last 7 days"
              description={`${week.delivered} delivered${week.failed ? `, ${week.failed} couldn’t be` : ""}. ${week.firstTryRate}% went through on the first try.`}
            >
              <DailyBars label="Deliveries" points={perDay(week.days, 7)} axis={{ per: "day", head: "Day", name: weekday }} />
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

const weekday = (day: string) => new Date(`${day}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "short", timeZone: "Asia/Kolkata" });

/** The stop they're riding to (or the bag to fetch): name, where, money, and the way there. */
function NextStop({ d, n, cod }: { d: RunDelivery; n: number; cod: number }) {
  const pickup = d.status === "READY";
  const a = d.order.address;
  const place = pickup ? d.outlet : a;
  const phone = place?.phone;
  return (
    <section aria-labelledby="next-stop" className="rounded-3xl bg-pn-green-900 p-5 text-pn-neutral-0 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-pn-green-200">
          {pickup ? "Pick this up first" : `Next stop · ${n}`}
        </p>
        <MoneyBadge cod={cod} />
      </div>
      <h2 id="next-stop" className="mt-3 font-display text-[2rem] leading-[1.1] font-semibold text-pn-neutral-0">
        {pickup ? (d.outlet?.name ?? "The nursery") : dropName(d)}
      </h2>
      <p className="mt-2 text-[0.9375rem] text-pn-green-100">{pickup ? d.outlet && `${d.outlet.addressLine1}, ${d.outlet.city}` : a && addressLine(a)}</p>
      <p className="mt-4 flex items-center gap-2.5 text-sm text-pn-green-100">
        <span className="flex -space-x-2">
          {d.items.slice(0, 3).map((i) => (
            <ItemThumb key={i.id} src={photoOf(i)} className="size-10 ring-2 ring-pn-green-900" />
          ))}
        </span>
        {itemCount(d)} item{itemCount(d) === 1 ? "" : "s"} · {d.order.orderNumber}
      </p>
      {!pickup && d.order.notes && (
        <p className="mt-4 flex gap-2.5 rounded-2xl bg-pn-green-800 px-4 py-3 text-sm">
          <StickyNote className="mt-0.5 size-4 shrink-0" aria-hidden />
          {d.order.notes}
        </p>
      )}
      <div className="mt-5 flex gap-2">
        {place && (
          <a
            href={mapsLink(place)}
            target="_blank"
            rel="noreferrer"
            className="flex h-14 flex-1 items-center justify-center gap-2 rounded-[0.875rem] bg-pn-marigold px-4 font-bold text-pn-charcoal hover:bg-pn-gold-500"
          >
            <Navigation className="size-5" aria-hidden />
            Show me the way
          </a>
        )}
        {phone && (
          <a href={telLink(phone)} aria-label={`Call ${pickup ? "the shop" : dropName(d)}`} className="grid size-14 shrink-0 place-items-center rounded-[0.875rem] bg-pn-green-800 hover:bg-pn-green-700">
            <Phone className="size-5" aria-hidden />
          </a>
        )}
      </div>
      <Link
        href={`/rider/deliveries/${d.id}`}
        className="mt-2 flex h-14 items-center justify-center gap-2 rounded-[0.875rem] bg-pn-neutral-0 font-bold text-pn-green-900 hover:bg-pn-sage-100"
      >
        {pickup ? "I’m here, check the bag" : "I’m here, hand it over"}
        <ArrowRight className="size-5" aria-hidden />
      </Link>
    </section>
  );
}
