"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { sendPushToUser } from "@/lib/push";

const BELL_PAGE_SIZE = 15;

export type NotificationType =
  | "ORDER_UPDATE"
  | "PAYMENT"
  | "RETURN_UPDATE"
  | "PROMOTION"
  | "PLANT_CARE"
  | "SYSTEM";

/**
 * Create a notification for a user.
 *
 * Server-internal: called from order/payment/return flows, never from a
 * client, so it takes an explicit userId rather than reading the session —
 * the acting user (an admin changing an order status) is not the recipient.
 *
 * Never throws. A notification is a courtesy; failing to record one must not
 * roll back the order status change that triggered it.
 */
export async function createNotification(input: {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
}): Promise<void> {
  try {
    await prisma.notification.create({ data: input });

    // Push mirrors the bell rather than being triggered separately, so the
    // two can never disagree about what a customer was told. sendPushToUser
    // no-ops when the user has no registered device and never throws.
    await sendPushToUser(input.userId, {
      title: input.title,
      body: input.message,
      link: input.link,
    });

    revalidatePath("/account");
  } catch (error) {
    console.warn("[notifications] failed to create", input.type, error);
  }
}

/** The bell's list: this user's most recent notifications, newest first. */
export async function getNotifications() {
  const session = await auth();
  if (!session?.user?.id) return [];

  return prisma.notification.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: "desc" },
    take: BELL_PAGE_SIZE,
  });
}

export async function getUnreadNotificationCount(): Promise<number> {
  const session = await auth();
  if (!session?.user?.id) return 0;

  return prisma.notification.count({
    where: { userId: session.user.id, isRead: false },
  });
}

/**
 * Scoped by userId in the WHERE clause rather than fetched-then-checked, so
 * marking someone else's notification read is not merely refused — it matches
 * nothing and cannot leak whether that id exists.
 */
export async function markNotificationRead(id: string): Promise<void> {
  const session = await auth();
  if (!session?.user?.id) return;

  await prisma.notification.updateMany({
    where: { id, userId: session.user.id },
    data: { isRead: true },
  });
  revalidatePath("/account");
}

export async function markAllNotificationsRead(): Promise<void> {
  const session = await auth();
  if (!session?.user?.id) return;

  await prisma.notification.updateMany({
    where: { userId: session.user.id, isRead: false },
    data: { isRead: true },
  });
  revalidatePath("/account");
}
