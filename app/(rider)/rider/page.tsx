export const dynamic = "force-dynamic";

import { Banknote, CheckCircle2, KeyRound, MapPin, Navigation, Phone, Store } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { codDuePaise } from "@/lib/deliveries";
import { RIDER_ROLE } from "@/lib/outlet-guard";
import { daysAgo } from "@/lib/outlet-products";
import { DELIVERY_STATUS_LABELS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { EmptyRow, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/admin/status-pill";
import { RiderActions } from "@/components/rider/rider-actions";
import { DeliveryChat } from "@/components/shared/delivery-chat";
import { getDeliveryChatUnread } from "@/lib/actions/delivery-chat";

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const paise = (d: unknown) => Math.round(Number(d) * 100);

/** Razorpay's method names, as a rider would say them. */
const METHOD_LABELS: Record<string, string> = {
  upi: "UPI",
  card: "Card",
  netbanking: "Net banking",
  wallet: "Wallet",
  emi: "EMI",
  GIFT_CARD: "Gift card",
};

const STEPS = [
  { status: "READY", label: "Assigned" },
  { status: "OUT_FOR_DELIVERY", label: "Picked up" },
  { status: "DELIVERED", label: "Delivered" },
];

function mapsLink(a: { latitude: number | null; longitude: number | null; addressLine1: string; city: string; pincode: string }) {
  const destination =
    a.latitude !== null && a.longitude !== null ? `${a.latitude},${a.longitude}` : `${a.addressLine1}, ${a.city} ${a.pincode}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

/**
 * Today's run: pick up at the outlet, drop at the door, OTP, cash. Only
 * deliveries the outlet gave this rider; the customer's contact shows only
 * while the drop is open.
 *
 * Every card answers the rider's three questions before they ring the bell:
 * where, what's in the bag, and whether to take money (and how much).
 */
export default async function RiderPage() {
  const session = await auth();
  const riderId = session!.user!.id!;

  const [run, history, cash] = await Promise.all([
    prisma.delivery.findMany({
      // Only while they still ride for that outlet: a removed rider loses the addresses.
      where: {
        riderId,
        status: { in: ["ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "DELIVERY_FAILED"] },
        outlet: { memberships: { some: { userId: riderId, role: RIDER_ROLE } } },
      },
      include: {
        outlet: { select: { name: true, phone: true, addressLine1: true, city: true, pincode: true, latitude: true, longitude: true } },
        items: { where: { cancelledAt: null }, select: { id: true, name: true, quantity: true, price: true, total: true } },
        order: {
          select: {
            orderNumber: true,
            notes: true,
            payments: { select: { method: true, status: true, amount: true } },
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
        proofNote: true,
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
  const [dueRows, unread] = await Promise.all([
    Promise.all(run.map(async (d) => [d.id, await codDuePaise(d.id)] as const)),
    getDeliveryChatUnread(run.map((d) => d.id)),
  ]);
  const due = new Map(dueRows);
  const inHand = new Map<string, number>();
  for (const c of cash) inHand.set(c.outlet.name, (inHand.get(c.outlet.name) ?? 0) + paise(c.amount));

  const count = (...s: string[]) => run.filter((d) => s.includes(d.status)).length;
  const toCollect = [...due.values()].reduce((a, b) => a + b, 0);
  const summary = [
    { label: "Being packed", value: String(count("ACCEPTED", "PREPARING")) },
    { label: "To pick up", value: String(count("READY")) },
    { label: "On the way", value: String(count("OUT_FOR_DELIVERY")) },
    { label: "Cash to collect", value: rupees(toCollect) },
  ];

  return (
    <>
      <div>
        <h1 className="text-xl font-semibold">Today&apos;s run</h1>
        <p className="text-sm text-muted-foreground">
          {run.length === 0 ? "Nothing to deliver right now." : `${run.length} ${run.length === 1 ? "delivery" : "deliveries"} with you`}
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {summary.map((s) => (
          <div key={s.label} className="pn-card p-3">
            <dt className="text-xs text-muted-foreground">{s.label}</dt>
            <dd className="mt-0.5 text-lg font-semibold">{s.value}</dd>
          </div>
        ))}
      </dl>

      {inHand.size > 0 && (
        <Panel title="Cash in hand" description="Hand this in at the nursery; they confirm it." bodyClassName="p-4">
          <ul className="space-y-1 text-sm">
            {[...inHand].map(([outlet, p]) => (
              <li key={outlet} className="flex justify-between">
                <span>{outlet}</span>
                <span className="font-semibold">{rupees(p)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {run.map((d) => {
        const a = d.order.address;
        const cod = due.get(d.id) ?? 0;
        const paid = d.order.payments.filter((p) => p.status === "CAPTURED" && p.method !== "COD");
        const itemsTotal = d.items.reduce((s, i) => s + paise(i.total), 0);
        const billTotal = itemsTotal + paise(d.fee);
        const packing = d.status === "ACCEPTED" || d.status === "PREPARING";
        const step = STEPS.findIndex((s) => s.status === d.status);

        return (
          <section key={d.id} className="pn-card overflow-hidden">
            <div className="flex items-start justify-between gap-3 p-4 pb-3">
              <div>
                <p className="font-semibold">{d.order.orderNumber}</p>
                {d.outlet && <p className="text-xs text-muted-foreground">From {d.outlet.name}</p>}
              </div>
              <StatusPill status={d.status} label={DELIVERY_STATUS_LABELS[d.status]} />
            </div>

            {/* Progress: assigned → picked up → delivered */}
            {!packing && d.status !== "DELIVERY_FAILED" && (
              <ol className="flex items-center gap-1 px-4 pb-3 text-[11px]">
                {STEPS.map((s, i) => (
                  <li key={s.status} className="flex flex-1 items-center gap-1">
                    <span
                      className={cn(
                        "flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold",
                        i <= step ? "border-pn-green-700 bg-pn-green-700 text-pn-neutral-0" : "border-border text-muted-foreground"
                      )}
                    >
                      {i < step ? <CheckCircle2 className="size-3" aria-hidden /> : i + 1}
                    </span>
                    <span className={i <= step ? "font-medium" : "text-muted-foreground"}>{s.label}</span>
                    {i < STEPS.length - 1 && <span className={cn("h-px flex-1", i < step ? "bg-pn-green-700" : "bg-border")} />}
                  </li>
                ))}
              </ol>
            )}

            <div className="space-y-3 border-t border-border p-4">
              {/* Money first: it's the one thing a rider can't fix afterwards. */}
              {cod > 0 ? (
                <div className="flex gap-3 rounded-lg bg-pn-gold-100 p-3">
                  <Banknote className="mt-0.5 size-5 shrink-0 text-pn-charcoal" aria-hidden />
                  <div className="text-sm">
                    <p className="font-semibold">Cash on delivery: collect {rupees(cod)}</p>
                    <p className="text-pn-charcoal/80">Take cash, or send the customer a UPI link when you arrive.</p>
                  </div>
                </div>
              ) : (
                <div className="flex gap-3 rounded-lg bg-pn-sage-100 p-3">
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-pn-green-700" aria-hidden />
                  <div className="text-sm">
                    <p className="font-semibold">Prepaid: don&apos;t collect any money</p>
                    <p className="text-muted-foreground">
                      {paid.length
                        ? `Paid ${paid.map((p) => `${rupees(paise(p.amount))} by ${METHOD_LABELS[p.method ?? ""] ?? "online payment"}`).join(" + ")} via Razorpay`
                        : "Paid online"}
                    </p>
                  </div>
                </div>
              )}

              {packing && d.outlet && (
                <p className="flex gap-2 text-sm text-muted-foreground">
                  <Store className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {d.outlet.name} is still packing this. You&apos;ll be able to pick it up once it&apos;s marked ready.
                </p>
              )}

              {d.outlet && d.status === "READY" && (
                <p className="flex gap-2 text-sm">
                  <Store className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    Pick up at <span className="font-medium">{d.outlet.name}</span>, {d.outlet.addressLine1}
                    {d.outlet.phone && (
                      <a className="ml-2 text-primary underline" href={`tel:${d.outlet.phone}`}>
                        Call
                      </a>
                    )}
                  </span>
                </p>
              )}

              {/* Customer details only once there's something to pick up: the outlet can still re-assign while packing. */}
              {a && !packing && (
                <div className="space-y-1.5 text-sm">
                  <p className="flex gap-2">
                    <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span>
                      <span className="font-medium">{a.name}</span>, {a.addressLine1}
                      {a.addressLine2 ? `, ${a.addressLine2}` : ""}
                      {a.landmark ? ` (near ${a.landmark})` : ""}, {a.city} {a.pincode}
                    </span>
                  </p>
                  <div className="flex flex-wrap gap-2 pl-6">
                    <a className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border px-3 font-medium" href={`tel:+91${a.phone.replace(/\D/g, "").slice(-10)}`}>
                      <Phone className="size-3.5" aria-hidden />
                      Call {a.phone}
                    </a>
                    <a
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border px-3 font-medium"
                      href={mapsLink(a)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Navigation className="size-3.5" aria-hidden />
                      Directions
                    </a>
                    <DeliveryChat
                      deliveryId={d.id}
                      userId={riderId}
                      as="rider"
                      label="Chat"
                      unread={unread[d.id] ?? 0}
                      className="min-h-9"
                    />
                  </div>
                  {d.order.notes && <p className="pl-6 text-muted-foreground">Note: {d.order.notes}</p>}
                </div>
              )}

              <details className="rounded-lg border border-border text-sm" open={d.status === "READY"}>
                <summary className="flex cursor-pointer justify-between p-3 font-medium">
                  <span>
                    {d.items.reduce((s, i) => s + i.quantity, 0)} items in the bag
                  </span>
                  <span>{rupees(billTotal)}</span>
                </summary>
                <ul className="space-y-1 border-t border-border p-3">
                  {d.items.map((i) => (
                    <li key={i.id} className="flex justify-between gap-3">
                      <span>
                        {i.quantity} × {i.name}
                      </span>
                      <span className="shrink-0 text-muted-foreground">{rupees(paise(i.total))}</span>
                    </li>
                  ))}
                  <li className="flex justify-between gap-3 text-muted-foreground">
                    <span>Delivery fee</span>
                    <span>{paise(d.fee) === 0 ? "Free" : rupees(paise(d.fee))}</span>
                  </li>
                  {cod > 0 && cod !== billTotal && (
                    <li className="flex justify-between gap-3 text-muted-foreground">
                      <span>After discounts and points</span>
                      <span>{rupees(cod)}</span>
                    </li>
                  )}
                </ul>
              </details>

              {d.status === "OUT_FOR_DELIVERY" && (
                <p className="flex gap-2 text-sm text-muted-foreground">
                  <KeyRound className="mt-0.5 size-4 shrink-0" aria-hidden />
                  Ask the customer for the 4-digit delivery OTP. It&apos;s on their order page.
                </p>
              )}
              {d.status === "DELIVERY_FAILED" && (
                <p className="text-sm text-pn-warning">Failed: {d.failReason}. Take it back to the nursery.</p>
              )}

              <RiderActions deliveryId={d.id} status={d.status} codDue={cod} codLinkUrl={d.codLinkUrl} />
            </div>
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
                    {h.proofNote ? " · photo proof" : " · OTP"}
                  </span>
                </span>
                <span className="text-muted-foreground">
                  {h.cashCollection
                    ? `${rupees(paise(h.cashCollection.amount))} ${h.cashCollection.mode === "UPI" ? "UPI" : "cash"}`
                    : "Prepaid"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
