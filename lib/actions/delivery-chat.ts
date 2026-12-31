"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { isRiderAt } from "@/lib/outlet-guard";
import { nudgeSupport } from "@/lib/realtime";
import { rateLimit, userKey } from "@/lib/rate-limit";
import { idSchema, parseOrThrow } from "@/lib/validation";
import { UserError } from "@/lib/user-error";

/**
 * Customer ↔ rider chat on one delivery. Only two people can read it: the
 * order's customer and the delivery's rider (while they still ride for that
 * outlet). It is writable from the moment a rider is on it until it's
 * handed over; afterwards it stays readable for disputes.
 *
 * Live updates reuse each user's private support channel as a doorbell
 * (lib/realtime.ts): a nudge carries no data, the chat refetches here.
 */
const OPEN = ["READY", "OUT_FOR_DELIVERY", "DELIVERY_FAILED"];

async function access(deliveryId: string) {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Unauthorized: sign-in required");
  const me = session.user.id;
  const id = parseOrThrow(idSchema, deliveryId);
  const d = await prisma.delivery.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      riderId: true,
      outletId: true,
      rider: { select: { name: true } },
      order: { select: { userId: true, user: { select: { name: true } } } },
    },
  });
  if (!d) throw new UserError("Delivery not found");
  const asRider = d.riderId === me && !!d.outletId && (await isRiderAt(me, d.outletId));
  const asCustomer = d.order.userId === me;
  if (!asRider && !asCustomer) throw new UserError("This chat isn't yours");
  return { d, me, asRider };
}

export async function getDeliveryChat(deliveryId: string) {
  const { d, asRider } = await access(deliveryId);
  // What the other side wrote is now read.
  await prisma.deliveryMessage.updateMany({
    where: { deliveryId: d.id, fromRider: !asRider, readAt: null },
    data: { readAt: new Date() },
  });
  const messages = await prisma.deliveryMessage.findMany({
    where: { deliveryId: d.id },
    select: { id: true, body: true, fromRider: true, createdAt: true, readAt: true },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  return {
    messages: messages.map((m) => ({ ...m, mine: m.fromRider === asRider })),
    canWrite: !!d.riderId && OPEN.includes(d.status),
    otherName: asRider ? d.order.user.name?.split(" ")[0] ?? "Customer" : d.rider?.name?.split(" ")[0] ?? "Your delivery person",
  };
}

const bodySchema = z.string().trim().min(1, "Type a message").max(500, "Keep it under 500 characters");

export async function sendDeliveryMessage(deliveryId: string, body: string) {
  const { d, me, asRider } = await access(deliveryId);
  if (!d.riderId || !OPEN.includes(d.status)) throw new UserError("This delivery is closed, so the chat is read-only");
  if (!rateLimit(`dchat:${userKey(me)}`, 30, 60_000)) throw new UserError("Slow down a little");
  const text = parseOrThrow(bodySchema, body);
  await prisma.deliveryMessage.create({ data: { deliveryId: d.id, senderId: me, fromRider: asRider, body: text } });
  await Promise.all([nudgeSupport(d.order.userId), nudgeSupport(d.riderId)]);
}

/** Unread messages from the other side, for a badge on the chat button. */
export async function getDeliveryChatUnread(rawIds: string[]) {
  const session = await auth();
  const parsed = z.array(idSchema).max(100).safeParse(rawIds);
  if (!session?.user?.id || !parsed.success || parsed.data.length === 0) return {};
  const deliveryIds = parsed.data;
  const rows = await prisma.deliveryMessage.groupBy({
    by: ["deliveryId"],
    where: {
      deliveryId: { in: deliveryIds },
      readAt: null,
      senderId: { not: session.user.id },
      delivery: { OR: [{ riderId: session.user.id }, { order: { userId: session.user.id } }] },
    },
    _count: true,
  });
  return Object.fromEntries(rows.map((r) => [r.deliveryId, r._count]));
}
