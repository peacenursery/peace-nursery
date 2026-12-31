import { formatArrival, orderStatusLabel, ORDER_STATUSES as S } from "@/lib/constants";
import { istDay } from "@/lib/datetime";

type Delivery = { status: string; mode: string; etaDaysMin: number; etaDaysMax: number };
type Glance = { status: string; createdAt: Date; deliveredAt: Date | null; deliveries: Delivery[] };

const DAY = 86_400_000;
const isPickup = (o: { deliveries: { mode: string }[] }) => o.deliveries.some((d) => d.mode === "PICKUP");

/** The one line a customer opens an order for. Days, never minutes. */
export function orderHeadline(o: Glance, now = new Date()): string {
  const pickup = isPickup(o);
  if (o.status === S.DELIVERED) {
    const on = o.deliveredAt?.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
    return `${pickup ? "Collected" : "Delivered"}${on ? ` ${on}` : ""}`;
  }
  if (o.status === S.CANCELLED || o.status === S.REFUNDED) return orderStatusLabel(o.status);
  if (o.status === S.PENDING) return "Waiting for payment";
  if (pickup) return o.status === S.PACKED ? "Ready to collect" : "Yours to collect";

  const live = o.deliveries.filter((d) => !["DELIVERED", "CANCELLED", "REJECTED"].includes(d.status));
  if (live.some((d) => d.status === "DELIVERY_FAILED")) return "We couldn't deliver it yet";
  // Its own rider has it: it comes today. A courier parcel goes by its dates.
  const out = live.filter((d) => d.mode === "LOCAL" && d.status === "OUT_FOR_DELIVERY").length;
  if (out > 0) return out < live.length ? "Part of it arrives today" : "Arriving today";
  if (live.length === 0) return orderStatusLabel(o.status);
  const last = live.reduce((a, b) => (b.etaDaysMax > a.etaDaysMax ? b : a));
  const by = istDay(o.createdAt.getTime() + last.etaDaysMax * DAY);
  if (by < istDay(now)) return "Taking longer than planned";
  if (by === istDay(now)) return "Arriving today";
  return formatArrival(last.etaDaysMin, last.etaDaysMax, o.createdAt);
}

/** The few steps worth a glance, and how many are done. Null once it left the usual path. */
export function orderSteps(o: { status: string; deliveries: { mode: string }[] }): { labels: string[]; done: number } | null {
  if (o.status === S.CANCELLED || o.status === S.REFUNDED || o.status === S.PENDING) return null;
  const packed = o.status !== S.CONFIRMED && o.status !== S.PROCESSING;
  if (isPickup(o)) return { labels: ["Paid", "Ready", "Collected"], done: o.status === S.DELIVERED ? 3 : packed ? 2 : 1 };
  return {
    labels: ["Ordered", "Packed", "On the way", "Delivered"],
    done: o.status === S.DELIVERED ? 4 : o.status === S.OUT_FOR_DELIVERY ? 3 : packed ? 2 : 1,
  };
}

/** The code is asked for at the door or the counter, until it's handed over. A courier never asks. */
export const needsCode = (d: { mode: string; status: string }) =>
  d.mode !== "COURIER" && !["AWAITING_PAYMENT", "DELIVERED", "CANCELLED", "REJECTED"].includes(d.status);
