"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import {
  optionalTextSchema,
  parseOrError,
  stripNullBytes,
} from "@/lib/validation";

const pushTokenSchema = z
  .string({ message: "A push token is required" })
  .transform(stripNullBytes)
  .pipe(
    z
      .string()
      .min(20, "That push token is not valid")
      .max(4096, "That push token is too long"),
  );

/**
 * Register this browser's FCM token against the signed-in user.
 *
 * Tokens are per-device, and FCM reissues them — the same browser can present
 * a new token after a reinstall or a permission reset. Upserting on the token
 * keeps that from accumulating duplicates, and re-points a token at the
 * current user if two people share a machine.
 */
export async function registerPushToken(
  token: string,
  userAgent?: string
): Promise<{ ok: boolean }> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false };

  const parsed = parseOrError(pushTokenSchema, token);
  if (!parsed.success) return { ok: false };

  const agentParsed = parseOrError(optionalTextSchema(500), userAgent);
  const userAgentValue = agentParsed.success ? agentParsed.data : null;

  try {
    await prisma.pushSubscription.upsert({
      where: { token: parsed.data },
      update: {
        userId: session.user.id,
        lastSeen: new Date(),
        userAgent: userAgentValue,
      },
      create: {
        token: parsed.data,
        userId: session.user.id,
        userAgent: userAgentValue,
      },
    });
    return { ok: true };
  } catch (error) {
    console.warn("[push] could not register token", error);
    return { ok: false };
  }
}

/** Called when a customer turns push off, or on sign-out from this device. */
export async function unregisterPushToken(token: string): Promise<void> {
  const session = await auth();
  if (!session?.user?.id) return;

  const parsed = parseOrError(pushTokenSchema, token);
  if (!parsed.success) return;

  // Scoped by userId so one customer cannot unregister another's device.
  await prisma.pushSubscription
    .deleteMany({ where: { token: parsed.data, userId: session.user.id } })
    .catch(() => {});
}

export async function hasPushSubscription(): Promise<boolean> {
  const session = await auth();
  if (!session?.user?.id) return false;

  const count = await prisma.pushSubscription.count({
    where: { userId: session.user.id },
  });
  return count > 0;
}
