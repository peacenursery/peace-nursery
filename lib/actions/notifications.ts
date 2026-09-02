"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";

export async function getNotificationPreferences() {
  const session = await auth();
  if (!session?.user?.id) return null;

  return prisma.notificationPreference.findUnique({
    where: { userId: session.user.id },
  });
}

export async function updateNotificationPreferences(data: {
  email?: boolean;
  sms?: boolean;
  push?: boolean;
  marketing?: boolean;
  offers?: boolean;
  plantCare?: boolean;
}) {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");

  const prefs = await prisma.notificationPreference.upsert({
    where: { userId: session.user.id },
    update: data,
    create: {
      userId: session.user.id,
      ...data,
    },
  });

  revalidatePath("/account");
  return prefs;
}
