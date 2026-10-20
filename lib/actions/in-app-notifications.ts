"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { idSchema, parseOrError } from "@/lib/validation";

const BELL_PAGE_SIZE = 15;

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

  const parsed = parseOrError(idSchema, id);
  if (!parsed.success) return;

  await prisma.notification.updateMany({
    where: { id: parsed.data, userId: session.user.id },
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
