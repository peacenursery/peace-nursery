"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { parseOrThrow } from "@/lib/validation";
import { UserError } from "@/lib/user-error";

const notificationPreferencesSchema = z
  .object({
    email: z.boolean().optional(),
    sms: z.boolean().optional(),
    push: z.boolean().optional(),
    marketing: z.boolean().optional(),
    offers: z.boolean().optional(),
    plantCare: z.boolean().optional(),
  })
  .strip();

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
  if (!session?.user?.id) throw new UserError("Not authenticated");

  const fields = parseOrThrow(notificationPreferencesSchema, data ?? {});

  const prefs = await prisma.notificationPreference.upsert({
    where: { userId: session.user.id },
    update: fields,
    create: {
      userId: session.user.id,
      ...fields,
    },
  });

  revalidatePath("/account");
  return prefs;
}
