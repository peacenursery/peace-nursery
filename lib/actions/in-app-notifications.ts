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

/**
 * The staff bell's one read: the newest notifications (with their quick
 * actions) and the unread count, for the signed-in user only. `limit` comes
 * from the browser, so it is clamped.
 */
export async function getMyInbox(limit: number = 30) {
  const session = await auth();
  if (!session?.user?.id) return { items: [], unread: 0 };
  const take = Math.min(50, Math.max(1, Math.trunc(Number(limit)) || 30));
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: "desc" },
      take,
      select: { id: true, type: true, title: true, message: true, link: true, actions: true, isRead: true, createdAt: true },
    }),
    prisma.notification.count({ where: { userId: session.user.id, isRead: false } }),
  ]);
  return {
    items: items.map((n) => ({
      ...n,
      createdAt: n.createdAt.toISOString(),
      actions: Array.isArray(n.actions) ? (n.actions as Array<{ label: string; href: string }>) : [],
    })),
    unread,
  };
}
