export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Banknote,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  CreditCard,
  MapPin,
  Navigation,
  Phone,
  ShoppingBag,
  StickyNote,
  Store,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { codDuePaise } from "@/lib/deliveries";
import { DELIVERY_OTP_MAX_TRIES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Notice } from "@/components/admin/page-header";
import { RiderActions } from "@/components/rider/rider-actions";
import { RunMap } from "@/components/rider/run-map-loader";
import { DeliveryChat } from "@/components/shared/delivery-chat";
import { getDeliveryChatUnread } from "@/lib/actions/delivery-chat";
import { DeliveryStatus, chip, sheet } from "@/components/rider/delivery-bits";
import { METHOD_LABELS, deliveryInclude, isOpen, isPacking, loadRun, mapsLink, paidBy, paise, riderScope, rupees } from "@/lib/rider-run";

export const metadata: Metadata = { title: "Delivery" };

const STEPS = [
  { status: "READY", label: "Pick up" },
  { status: "OUT_FOR_DELIVERY", label: "On the way" },
  { status: "DELIVERED", label: "Delivered" },
];

const stamp = (d: Date) =>
  d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/**
 * One delivery, everything needed at the door: the map, whether to take
 * money, who and where, the OTP step, then status, payment and the bag.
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
    open ? codDuePaise(d.id) : Promise.resolve(0),
    open ? getDeliveryChatUnread([d.id]) : Promise.resolve({} as Record<string, number>),
    open ? loadRun(riderId) : Promise.resolve(null),
  ]);
  const a = open && !packing ? d.order.address : null;
  const itemsTotal = d.items.reduce((s, i) => s + paise(i.total), 0);
  const billTotal = itemsTotal + paise(d.fee);
  const itemCount = d.items.reduce((s, i) => s + i.quantity, 0);
  const step = STEPS.findIndex((s) => s.status === d.status);
  const n = run?.numberOf.get(d.id);
  // Next in the run, so the delivery person can go straight on after this one.
  const next = run ? run.run[run.run.findIndex((r) => r.id === d.id) + 1] : undefined;

  const pin = a?.latitude != null && a.longitude != null ? { lat: a.latitude, lng: a.longitude } : null;
  const nursery = d.outlet?.latitude != null && d.outlet.longitude != null ? { lat: d.outlet.latitude, lng: d.outlet.longitude } : null;
  const route = d.status === "READY" ? d.outlet : a;
  const timeline = [
    { label: "Assigned to you", at: d.createdAt },
    { label: "Accepted by the nursery", at: d.acceptedAt },
    ...(d.status === "DELIVERY_FAILED" ? [{ label: `Couldn’t deliver${d.failReason ? `: ${d.failReason}` : ""}`, at: d.updatedAt }] : []),
    { label: "Delivered", at: d.deliveredAt },
  ].filter((t): t is { label: string; at: Date } => t.at !== null);

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <Link
        href={open ? "/rider" : "/rider/deliveries?view=done"}
        className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm font-medium text-pn-neutral-650 hover:bg-pn-sage-100 hover:text-foreground"
      >
        <ChevronLeft className="size-4" aria-hidden />
        {open ? "Today" : "Deliveries"}
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">{d.order.orderNumber}</h1>
          <p className="text-sm text-pn-neutral-650">
            {d.outlet ? `From ${d.outlet.name}` : "Nursery"}
            {n && run ? ` · stop ${n} of ${run.run.length}` : ""}
          </p>
        </div>
        <DeliveryStatus status={d.status} />
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="space-y-4">
          {(pin || nursery) && (
            <section className={sheet} aria-label="Map">
              <RunMap
                stops={pin ? [{ id: d.id, n: n ?? 1, ...pin, label: `${d.order.orderNumber} · ${a!.name}`, onTheWay: d.status === "OUT_FOR_DELIVERY" }] : []}
                nurseries={nursery && d.outlet ? [{ name: d.outlet.name, ...nursery }] : []}
                className="h-56 w-full sm:h-72"
              />
              {route && open && (
                <a
                  href={mapsLink(route)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-11 items-center justify-between border-t border-pn-neutral-200 px-4 text-sm font-medium hover:bg-pn-sage-50"
                >
                  {d.status === "READY" ? "Directions to the nursery" : "Directions to the customer"}
                  <Navigation className="size-4" aria-hidden />
                </a>
              )}
            </section>
          )}

          {/* Progress: pick up → on the way → delivered */}
          {step >= 0 && (
            <ol className={cn(sheet, "flex items-center gap-1 p-3 text-xs")}>
              {STEPS.map((s, i) => (
                <li key={s.status} className="flex flex-1 items-center gap-1.5">
                  <span
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold",
                      i <= step ? "bg-pn-green-700 text-pn-neutral-0" : "bg-pn-neutral-200 text-pn-neutral-700"
                    )}
                  >
                    {i < step ? <CheckCircle2 className="size-3.5" aria-hidden /> : i + 1}
                  </span>
                  <span className={i <= step ? "font-semibold" : "text-pn-neutral-650"}>{s.label}</span>
                  {i < STEPS.length - 1 && <span className={cn("h-px flex-1", i < step ? "bg-pn-green-700" : "bg-pn-neutral-300")} />}
                </li>
              ))}
            </ol>
          )}

          {/* Money first: it's the one thing that can't be fixed afterwards. */}
          {open && d.status !== "DELIVERY_FAILED" && (
            <div className={cn(sheet, "flex flex-wrap items-center justify-between gap-3 p-4")}>
              <div>
                <p className="font-semibold">{cod > 0 ? `Collect ${rupees(cod)} at the door` : "Don’t collect any money"}</p>
                <p className="text-sm text-pn-neutral-650">
                  {cod > 0 ? "Cash, or show them a UPI QR when you arrive." : `Paid online${paidBy(d) ? ` by ${paidBy(d)}` : ""}.`}
                </p>
              </div>
              <span
                className={cn(
                  "grid size-11 shrink-0 place-items-center rounded-full",
                  cod > 0 ? "bg-pn-warning-tint text-pn-warning-ink" : "bg-pn-sage-100 text-pn-green-700"
                )}
                aria-hidden
              >
                {cod > 0 ? <Banknote className="size-5" /> : <CheckCircle2 className="size-5" />}
              </span>
            </div>
          )}

          {d.status === "DELIVERY_FAILED" && (
            <Notice tone="danger" title={`Failed: ${d.failReason}`}>
              Take it back to the nursery.
            </Notice>
          )}

          {packing && d.outlet && (
            <Notice tone="info" icon={Store} title={`${d.outlet.name} is still packing this`}>
              You can pick it up once it’s marked ready. The customer’s address shows then.
            </Notice>
          )}

          {d.outlet && d.status === "READY" && (
            <section className={cn(sheet, "flex items-center gap-3 p-4 text-sm")}>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-pn-sage-100 text-pn-green-700">
                <Store className="size-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                Pick up at <span className="font-semibold">{d.outlet.name}</span>
                <span className="block text-pn-neutral-650">
                  {d.outlet.addressLine1}, {d.outlet.city}
                </span>
              </span>
              {d.outlet.phone && (
                <a className={cn(chip, "shrink-0 px-3")} href={`tel:${d.outlet.phone}`}>
                  <Phone className="size-4" aria-hidden />
                  Call
                </a>
              )}
            </section>
          )}

          {a && (
            <section className={cn(sheet, "space-y-3 p-4 text-sm")} aria-label="Customer">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-pn-sage-100 text-pn-green-700">
                  <MapPin className="size-5" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-base font-semibold">{a.name}</span>
                  <span className="block text-pn-neutral-650">{a.phone}</span>
                  <span className="mt-1 block text-pn-neutral-700">
                    {a.addressLine1}
                    {a.addressLine2 ? `, ${a.addressLine2}` : ""}
                    {a.landmark ? ` (near ${a.landmark})` : ""}, {a.city} {a.pincode}
                  </span>
                </span>
              </div>
              {d.order.notes && (
                <p className="flex gap-2 rounded-xl bg-pn-cream p-3 text-pn-neutral-700">
                  <StickyNote className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {d.order.notes}
                </p>
              )}
              <div className="grid grid-cols-3 gap-2">
                <a className={chip} href={`tel:+91${a.phone.replace(/\D/g, "").slice(-10)}`}>
                  <Phone className="size-4" aria-hidden />
                  Call
                </a>
                <a className={chip} href={mapsLink(a)} target="_blank" rel="noreferrer">
                  <Navigation className="size-4" aria-hidden />
                  Directions
                </a>
                <DeliveryChat
                  deliveryId={d.id}
                  userId={riderId}
                  as="rider"
                  label="Chat"
                  unread={unread[d.id] ?? 0}
                  className="min-h-11 w-full rounded-xl font-medium"
                />
              </div>
            </section>
          )}

          {(d.status === "READY" || d.status === "OUT_FOR_DELIVERY") && (
            <section className={cn(sheet, "space-y-3 p-4")} aria-labelledby="step-title">
              <h2 id="step-title" className="flex flex-wrap items-center gap-2 text-base font-semibold">
                {d.status === "OUT_FOR_DELIVERY" ? "Delivery OTP" : "Pick up"}
                {d.status === "OUT_FOR_DELIVERY" && d.otpTries > 0 && (
                  <span className="ml-auto text-xs font-normal text-pn-warning-ink">
                    {Math.max(0, DELIVERY_OTP_MAX_TRIES - d.otpTries)} of {DELIVERY_OTP_MAX_TRIES} tries left
                  </span>
                )}
              </h2>
              <RiderActions deliveryId={d.id} status={d.status} codDue={cod} codLinkUrl={d.codLinkUrl} />
            </section>
          )}

          {next && (
            <Link
              href={`/rider/deliveries/${next.id}`}
              className={cn(sheet, "flex min-h-14 items-center justify-between gap-3 px-4 text-sm font-medium hover:bg-pn-sage-50")}
            >
              <span>
                Next stop: <span className="font-semibold">{next.order.orderNumber}</span>
              </span>
              <ChevronLeft className="size-4 rotate-180" aria-hidden />
            </Link>
          )}
        </div>

        <aside className="space-y-4" aria-label="Order details">
          <section className={cn(sheet, "text-sm")} aria-labelledby="status-title">
            <h2 id="status-title" className="border-b border-pn-neutral-200 px-4 py-3 text-base font-semibold">
              Status
            </h2>
            <ol className="space-y-3 p-4">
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
            <h2 id="pay-title" className="flex items-center gap-2 border-b border-pn-neutral-200 px-4 py-3 text-base font-semibold">
              <CreditCard className="size-4 text-pn-neutral-650" aria-hidden />
              Payment
            </h2>
            <dl className="divide-y divide-pn-neutral-200">
              <div className="flex justify-between gap-3 px-4 py-2.5">
                <dt className="text-pn-neutral-650">Order total</dt>
                <dd className="font-semibold tabular-nums">{rupees(paise(d.order.total))}</dd>
              </div>
              {d.order.payments.map((p, i) => (
                <div key={i} className="flex justify-between gap-3 px-4 py-2.5">
                  <dt className="text-pn-neutral-650">
                    {p.method === "COD" ? "Cash on delivery" : (METHOD_LABELS[p.method ?? ""] ?? "Online")}
                    <span className="ml-1.5 text-xs">· {p.status.toLowerCase()}</span>
                  </dt>
                  <dd className="tabular-nums">{rupees(paise(p.amount))}</dd>
                </div>
              ))}
              {open && d.status !== "DELIVERY_FAILED" && (
                <div className="flex justify-between gap-3 px-4 py-2.5">
                  <dt className="font-medium">To collect at the door</dt>
                  <dd className={cn("font-semibold tabular-nums", cod > 0 && "text-pn-warning-ink")}>{cod > 0 ? rupees(cod) : "Nothing"}</dd>
                </div>
              )}
              {d.cashCollection && (
                <div className="flex justify-between gap-3 px-4 py-2.5">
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

          <details className={cn(sheet, "group text-sm")} open>
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 font-medium [&::-webkit-details-marker]:hidden">
              <ShoppingBag className="size-4 text-pn-neutral-650" aria-hidden />
              <span className="flex-1">
                {itemCount} {itemCount === 1 ? "item" : "items"} in the bag
              </span>
              <span className="tabular-nums">{rupees(billTotal)}</span>
              <ChevronDown className="size-4 text-pn-neutral-650 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <ul className="space-y-1.5 border-t border-pn-neutral-200 p-4">
              {d.items.map((i) => (
                <li key={i.id} className="flex justify-between gap-3">
                  <span>
                    <span className="tabular-nums">{i.quantity} ×</span> {i.name}
                  </span>
                  <span className="shrink-0 text-pn-neutral-650 tabular-nums">{rupees(paise(i.total))}</span>
                </li>
              ))}
              <li className="flex justify-between gap-3 text-pn-neutral-650">
                <span>Delivery fee</span>
                <span className="tabular-nums">{paise(d.fee) === 0 ? "Free" : rupees(paise(d.fee))}</span>
              </li>
            </ul>
          </details>
        </aside>
      </div>
    </div>
  );
}
