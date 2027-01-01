export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Banknote, CheckCircle2, LifeBuoy, Navigation, Phone, StickyNote, Store } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { codDuePaise } from "@/lib/deliveries";
import { DELIVERY_OTP_MAX_TRIES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Notice, PageHeader } from "@/components/admin/page-header";
import { RiderActions } from "@/components/rider/rider-actions";
import { RunMap } from "@/components/rider/run-map-loader";
import { ActionDialog } from "@/components/shared/action-dialog";
import { DeliveryChat } from "@/components/shared/delivery-chat";
import { NewSupportTicket } from "@/components/shared/new-support-ticket";
import { getDeliveryChatUnread } from "@/lib/actions/delivery-chat";
import { DeliveryStatus, DropRow, chip, sheet } from "@/components/rider/delivery-bits";
import { BagList } from "@/components/outlet/pack-order";
import {
  METHOD_LABELS,
  addressLine,
  deliveryInclude,
  dropName,
  isOpen,
  isPacking,
  itemCount,
  loadRun,
  mapsLink,
  paise,
  photoOf,
  riderScope,
  rupees,
  telLink,
} from "@/lib/rider-run";

export const metadata: Metadata = { title: "Delivery" };

const darkChip = "inline-flex min-h-12 items-center justify-center gap-2 rounded-[0.875rem] bg-pn-green-800 px-4 font-bold hover:bg-pn-green-700";

const stamp = (d: Date) =>
  d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/**
 * One delivery, in the order it happens: fetch the bag, ride there, take the
 * money, ask for the code. Map, bag, money and history sit beside it.
 * The customer's contact shows only while the drop is open and packed.
 */
export default async function RiderDeliveryPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const session = await auth();
  const riderId = session!.user!.id!;

  const d = await prisma.delivery.findFirst({ where: { id, ...riderScope(riderId) }, include: deliveryInclude });
  if (!d) notFound();

  const open = isOpen(d.status);
  const packing = isPacking(d.status);
  const [cod, unread, run] = await Promise.all([
    open && d.status !== "DELIVERY_FAILED" ? codDuePaise(d.id) : 0,
    open ? getDeliveryChatUnread([d.id]) : ({} as Record<string, number>),
    loadRun(riderId),
  ]);
  const a = open && !packing ? d.order.address : null;
  const n = run.numberOf.get(d.id);
  // The one after this, or after a finished one the first that can be ridden to.
  const next = open ? run.run[run.run.findIndex((r) => r.id === d.id) + 1] : run.run.find((r) => !isPacking(r.status) && r.status !== "DELIVERY_FAILED");
  const bag = d.items.map((i) => ({ id: i.id, name: i.name, quantity: i.quantity, image: photoOf(i) ?? null }));
  const count = itemCount(d);
  /** Where they go now: the shop to fetch it or bring it back, the customer to deliver it. */
  const toShop = d.status === "READY" || d.status === "DELIVERY_FAILED";

  const pin = a?.latitude != null && a.longitude != null ? { lat: a.latitude, lng: a.longitude } : null;
  const nursery = d.outlet?.latitude != null && d.outlet.longitude != null ? { lat: d.outlet.latitude, lng: d.outlet.longitude } : null;
  const route = toShop ? d.outlet : a;
  const timeline = [
    { label: "Assigned to you", at: d.createdAt },
    { label: "Accepted by the nursery", at: d.acceptedAt },
    ...(d.status === "DELIVERY_FAILED" ? [{ label: `Couldn’t deliver${d.failReason ? `: ${d.failReason}` : ""}`, at: d.updatedAt }] : []),
    { label: "Delivered", at: d.deliveredAt },
  ].filter((t): t is { label: string; at: Date } => t.at !== null);

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHeader
        title={d.status === "READY" ? "Pick up" : dropName(d)}
        description={`${n ? `Stop ${n} of ${run.run.length} · ` : ""}${d.order.orderNumber} · ${count} item${count === 1 ? "" : "s"}`}
        back={open ? { href: "/rider", label: "Today" } : { href: "/rider/deliveries?view=done", label: "Deliveries" }}
        actions={<DeliveryStatus status={d.status} />}
      />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="space-y-4">
          {d.status === "DELIVERED" && (
            <section className="rounded-3xl bg-pn-green-900 p-6 text-center text-pn-neutral-0">
              <CheckCircle2 className="mx-auto size-10 text-pn-marigold" aria-hidden />
              <h2 className="mt-3 font-display text-[1.75rem] leading-tight font-semibold text-pn-neutral-0">Delivered to {d.order.address?.name ?? "the customer"}</h2>
              <p className="mt-1 text-pn-green-100">
                {d.cashCollection
                  ? d.cashCollection.mode === "UPI"
                    ? `${rupees(paise(d.cashCollection.amount))} came in by UPI.`
                    : `${rupees(paise(d.cashCollection.amount))} ${d.cashCollection.depositedAt ? "was handed in to the shop." : "is added to your cash."}`
                  : "It was already paid."}
              </p>
            </section>
          )}

          {d.status === "DELIVERY_FAILED" && (
            <Notice tone="danger" title={`Couldn’t deliver${d.failReason ? `: ${d.failReason}` : ""}`}>
              Take it back to {d.outlet?.name ?? "the nursery"}. They decide whether to send it again.
            </Notice>
          )}

          {packing && d.outlet && (
            <Notice tone="info" icon={Store} title={`${d.outlet.name} is still packing this`}>
              You can pick it up once it’s marked ready. The customer’s address shows then.
            </Notice>
          )}

          {toShop && d.outlet && (
            <section className="rounded-3xl bg-pn-green-900 p-5 text-pn-neutral-0" aria-label="The shop">
              <div className="flex items-start gap-3">
                <Store className="mt-1 size-5 shrink-0" aria-hidden />
                <div className="min-w-0">
                  <p className="text-lg font-bold">{d.outlet.name}</p>
                  <p className="text-sm text-pn-green-100">
                    {d.status === "READY" ? `Ask for the bag ${d.order.orderNumber}` : "Hand it back here"} · {d.outlet.addressLine1}, {d.outlet.city}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex gap-2 [&>a]:flex-1">
                {d.outlet.phone && (
                  <a className={darkChip} href={telLink(d.outlet.phone)}>
                    <Phone className="size-4" aria-hidden />
                    Call
                  </a>
                )}
                <a className={darkChip} href={mapsLink(d.outlet)} target="_blank" rel="noreferrer">
                  <Navigation className="size-4" aria-hidden />
                  Route
                </a>
              </div>
            </section>
          )}

          {/* Money first: it's the one thing that can't be fixed afterwards. */}
          {d.status === "READY" && (
            <p className={cn("flex items-center gap-3 rounded-2xl px-4 py-3.5 font-semibold", cod > 0 ? "bg-pn-gold-100" : "bg-pn-green-100 text-pn-green-900")}>
              {cod > 0 ? <Banknote className="size-5 shrink-0" aria-hidden /> : <CheckCircle2 className="size-5 shrink-0" aria-hidden />}
              {cod > 0 ? `Collect ${rupees(cod)} at the door.` : "Already paid. Don’t collect any money."}
            </p>
          )}

          {a && (
            <section className={cn(sheet, "space-y-4 p-4 sm:p-5")} aria-label="Customer">
              <div>
                {d.status === "READY" && <p className="text-lg font-bold">Then to {a.name}</p>}
                <p className="text-[0.9375rem]">{addressLine(a)}</p>
                <p className="mt-0.5 text-sm text-pn-neutral-650 tabular-nums">{a.phone}</p>
              </div>
              {d.order.notes && (
                <p className="flex gap-2.5 rounded-2xl bg-pn-gold-100 px-4 py-3 text-[0.9375rem]">
                  <StickyNote className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {d.order.notes}
                </p>
              )}
              <div className="grid grid-cols-3 gap-2 text-[0.9375rem]">
                <a className={chip} href={telLink(a.phone)}>
                  <Phone className="size-4" aria-hidden />
                  Call
                </a>
                <a className={chip} href={mapsLink(a)} target="_blank" rel="noreferrer">
                  <Navigation className="size-4" aria-hidden />
                  Route
                </a>
                <DeliveryChat deliveryId={d.id} userId={riderId} as="rider" label="Chat" unread={unread[d.id] ?? 0} className="min-h-11 w-full rounded-[0.875rem] font-bold" />
              </div>
            </section>
          )}

          <RiderActions
            deliveryId={d.id}
            status={d.status}
            codDue={cod}
            codLinkUrl={d.codLinkUrl}
            triesLeft={d.otpTries > 0 ? Math.max(0, DELIVERY_OTP_MAX_TRIES - d.otpTries) : null}
            phone={a ? telLink(a.phone) : null}
            bag={bag}
          />

          <ActionDialog
            label="Something wrong? Ask for help"
            icon={<LifeBuoy data-icon="inline-start" />}
            size="lg"
            title={`Help with ${d.order.orderNumber}`}
            description="Peace Nursery gets this with the order attached."
            triggerClassName="h-12 w-full rounded-[0.875rem] font-bold"
          >
            <NewSupportTicket deliveryId={d.id} />
          </ActionDialog>

          {next && (
            <section aria-labelledby="next-title" className="space-y-2.5">
              <h2 id="next-title" className="text-[1.0625rem] font-bold">
                {open ? "After this" : "Next stop"}
              </h2>
              <ul>
                <DropRow d={next} n={run.numberOf.get(next.id)} cod={run.due.get(next.id) ?? 0} />
              </ul>
            </section>
          )}
        </div>

        <aside className="space-y-4" aria-label="Order details">
          {(pin || nursery) && open && (
            <section className={sheet} aria-label="Map">
              <RunMap
                stops={pin ? [{ id: d.id, n: n ?? 1, ...pin, label: `${d.order.orderNumber} · ${a!.name}`, onTheWay: d.status === "OUT_FOR_DELIVERY" }] : []}
                nurseries={nursery && d.outlet ? [{ name: d.outlet.name, ...nursery }] : []}
                className="h-56 w-full sm:h-64"
              />
              {route && (
                <a href={mapsLink(route)} target="_blank" rel="noreferrer" className="flex min-h-12 items-center justify-between px-5 text-sm font-bold hover:bg-pn-sage-100">
                  {toShop ? "Route to the shop" : "Route to the customer"}
                  <Navigation className="size-4" aria-hidden />
                </a>
              )}
            </section>
          )}
          {d.status !== "READY" && (
            <section className={cn(sheet, "p-4 sm:p-5")}>
              <BagList items={bag} title="In the bag" />
            </section>
          )}

          <section className={cn(sheet, "text-sm")} aria-labelledby="status-title">
            <h2 id="status-title" className="px-4 pt-4 text-[1.0625rem] font-bold sm:px-5">
              Status
            </h2>
            <ol className="space-y-3 p-4 sm:px-5">
              {timeline.map((t) => (
                <li key={t.label} className="flex gap-3">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-pn-green-700" aria-hidden />
                  <span className="flex-1">{t.label}</span>
                  <span className="text-pn-neutral-650 tabular-nums">{stamp(t.at)}</span>
                </li>
              ))}
              {d.attempts > 1 && <li className="pl-5 text-pn-neutral-650">{d.attempts} attempts so far</li>}
              {d.proofNote && <li className="pl-5 text-pn-neutral-650">Photo proof: {d.proofNote}</li>}
              {d.closeReason && <li className="pl-5 text-pn-neutral-650">Note: {d.closeReason}</li>}
            </ol>
          </section>

          <section className={cn(sheet, "text-sm")} aria-labelledby="pay-title">
            <h2 id="pay-title" className="px-4 pt-4 pb-1 text-[1.0625rem] font-bold sm:px-5">
              Money
            </h2>
            <dl className="divide-y divide-pn-neutral-200">
              <div className="flex justify-between gap-3 px-4 py-2.5 sm:px-5">
                <dt className="text-pn-neutral-650">Order total</dt>
                <dd className="font-semibold tabular-nums">{rupees(paise(d.order.total))}</dd>
              </div>
              {d.order.payments.map((p, i) => (
                <div key={i} className="flex justify-between gap-3 px-4 py-2.5 sm:px-5">
                  <dt className="text-pn-neutral-650">
                    {p.method === "COD" ? "Cash on delivery" : (METHOD_LABELS[p.method ?? ""] ?? "Online")}
                    <span className="ml-1.5 text-xs">· {p.status === "CAPTURED" ? "paid" : p.status.toLowerCase()}</span>
                  </dt>
                  <dd className="tabular-nums">{rupees(paise(p.amount))}</dd>
                </div>
              ))}
              {open && d.status !== "DELIVERY_FAILED" && (
                <div className="flex justify-between gap-3 px-4 py-2.5 sm:px-5">
                  <dt className="font-medium">To collect at the door</dt>
                  <dd className={cn("font-semibold tabular-nums", cod > 0 && "text-pn-warning-ink")}>{cod > 0 ? rupees(cod) : "Nothing"}</dd>
                </div>
              )}
              {d.cashCollection && (
                <div className="flex justify-between gap-3 px-4 py-2.5 sm:px-5">
                  <dt className="text-pn-neutral-650">Collected</dt>
                  <dd className="text-right font-semibold">
                    {rupees(paise(d.cashCollection.amount))} {d.cashCollection.mode === "UPI" ? "by UPI" : "cash"}
                    {d.cashCollection.mode === "CASH" && (
                      <span className="block text-xs font-normal text-pn-neutral-650">
                        {d.cashCollection.depositedAt ? "Handed in" : "Not handed in yet"}
                      </span>
                    )}
                  </dd>
                </div>
              )}
            </dl>
          </section>

        </aside>
      </div>
    </div>
  );
}
