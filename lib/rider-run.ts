import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { codDuePaise } from "@/lib/deliveries";
import { RIDER_ROLE } from "@/lib/outlet-guard";

/**
 * The delivery person's app reads deliveries through here: Today, the
 * deliveries list, one delivery, the map. Open drops only while they still
 * ride for that nursery (a removed delivery person loses the addresses);
 * finished ones stay in their history.
 */

export const OPEN_STATUSES = ["ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "DELIVERY_FAILED"];

/** The run, in the order it's worked: drops in hand, pick-ups, returns, then packing. */
export const STAGES = [
  { key: "OUT_FOR_DELIVERY", title: "On the way", hint: "Drop these at the door.", statuses: ["OUT_FOR_DELIVERY"] },
  { key: "READY", title: "Pick up", hint: "Packed and waiting at the nursery.", statuses: ["READY"] },
  { key: "DELIVERY_FAILED", title: "Bring back", hint: "Couldn’t deliver: return these to the nursery.", statuses: ["DELIVERY_FAILED"] },
  { key: "PACKING", title: "Being packed", hint: "Ready to pick up once the nursery marks them packed.", statuses: ["ACCEPTED", "PREPARING"] },
] as const;

export const PACKING_STATUSES = ["ACCEPTED", "PREPARING"];
export const isPacking = (status: string) => status === "ACCEPTED" || status === "PREPARING";
export const isOpen = (status: string) => OPEN_STATUSES.includes(status);

/** Deliveries this person may see: open ones only while on the nursery's team. */
export function riderScope(riderId: string): Prisma.DeliveryWhereInput {
  return {
    riderId,
    OR: [
      { status: { notIn: OPEN_STATUSES } },
      { status: { in: OPEN_STATUSES }, outlet: { memberships: { some: { userId: riderId, role: RIDER_ROLE } } } },
    ],
  };
}

export const deliveryInclude = {
  outlet: { select: { name: true, phone: true, addressLine1: true, city: true, pincode: true, latitude: true, longitude: true } },
  items: {
    where: { cancelledAt: null },
    select: {
      id: true,
      name: true,
      quantity: true,
      price: true,
      total: true,
      variant: { select: { product: { select: { media: { where: { isPrimary: true }, take: 1, select: { url: true } } } } } },
    },
  },
  cashCollection: { select: { amount: true, mode: true, depositedAt: true } },
  order: {
    select: {
      orderNumber: true,
      notes: true,
      total: true,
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
} satisfies Prisma.DeliveryInclude;

export type RunDelivery = Prisma.DeliveryGetPayload<{ include: typeof deliveryInclude }>;

/** Today's open drops in working order, numbered 1..n like their map pins, with cash due on each (none once it's going back). */
export async function loadRun(riderId: string) {
  const run = await prisma.delivery.findMany({
    where: { ...riderScope(riderId), status: { in: OPEN_STATUSES } },
    include: deliveryInclude,
    orderBy: { createdAt: "asc" },
  });
  const ordered = STAGES.flatMap((st) => run.filter((d) => (st.statuses as readonly string[]).includes(d.status)));
  const due = new Map(await Promise.all(ordered.map(async (d) => [d.id, d.status === "DELIVERY_FAILED" ? 0 : await codDuePaise(d.id)] as const)));
  const numberOf = new Map(ordered.map((d, i) => [d.id, i + 1]));
  return { run: ordered, due, numberOf };
}

/** Pins for the map: drops with a known spot and the nurseries to collect from. */
export function mapPoints(run: RunDelivery[], numberOf: Map<string, number>) {
  const stops = run.flatMap((d) =>
    d.order.address?.latitude != null && d.order.address.longitude != null && !isPacking(d.status)
      ? [
          {
            id: d.id,
            n: numberOf.get(d.id)!,
            lat: d.order.address.latitude,
            lng: d.order.address.longitude,
            label: `${d.order.orderNumber} · ${d.order.address.name}`,
            onTheWay: d.status === "OUT_FOR_DELIVERY",
            href: `/rider/deliveries/${d.id}`,
          },
        ]
      : []
  );
  const nurseries = [
    ...new Map(
      run.flatMap((d) =>
        d.outlet?.latitude != null && d.outlet.longitude != null
          ? [[d.outlet.name, { name: d.outlet.name, lat: d.outlet.latitude, lng: d.outlet.longitude }] as const]
          : []
      )
    ).values(),
  ];
  return { stops, nurseries };
}

/** The customer's name once it's packed (before that the rider isn't shown them), else the nursery's. */
export const dropName = (d: RunDelivery) => (isPacking(d.status) ? undefined : d.order.address?.name) ?? d.outlet?.name ?? "Nursery";
export const itemCount = (d: RunDelivery) => d.items.reduce((s, i) => s + i.quantity, 0);
export const photoOf = (i: RunDelivery["items"][number] | undefined) => i?.variant.product.media[0]?.url;
/** "House 14, Matwari (near the water tank), Ranchi 834001" */
export const addressLine = (a: NonNullable<RunDelivery["order"]["address"]>) =>
  `${a.addressLine1}${a.addressLine2 ? `, ${a.addressLine2}` : ""}${a.landmark ? ` (near ${a.landmark})` : ""}, ${a.city} ${a.pincode}`;
export const telLink = (phone: string) => `tel:+91${phone.replace(/\D/g, "").slice(-10)}`;

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
export const paise = (d: unknown) => Math.round(Number(d) * 100);

/** Cashfree's payment groups, as a delivery person would say them. */
export const METHOD_LABELS: Record<string, string> = {
  upi: "UPI",
  credit_card: "Card",
  debit_card: "Card",
  prepaid_card: "Card",
  net_banking: "Net banking",
  wallet: "Wallet",
  pay_later: "Pay later",
  cardless_emi: "EMI",
  GIFT_CARD: "Gift card",
};

export function paidBy(d: RunDelivery) {
  const paid = d.order.payments.filter((p) => p.status === "CAPTURED" && p.method !== "COD");
  return paid.length ? [...new Set(paid.map((p) => METHOD_LABELS[p.method ?? ""] ?? "online"))].join(" + ") : undefined;
}

export function mapsLink(a: { latitude: number | null; longitude: number | null; addressLine1: string; city: string; pincode: string }) {
  const destination =
    a.latitude !== null && a.longitude !== null ? `${a.latitude},${a.longitude}` : `${a.addressLine1}, ${a.city} ${a.pincode}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

export const shortDate = (d: Date | null | undefined) =>
  d ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) : "";
