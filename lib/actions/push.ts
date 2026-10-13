"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import {
  optionalTextSchema,
  parseOrError,
  stripNullBytes,
} from "@/lib/validation";

/** A PushSubscription.toJSON() from the browser. */
const subscriptionSchema = z
  .object({
    endpoint: z
      .string()
      .transform(stripNullBytes)
      .pipe(z.url({ protocol: /^https$/, message: "That push endpoint is not valid" }).max(2048)),
    keys: z.object({
      p256dh: z.string().min(20).max(256),
      auth: z.string().min(8).max(64),
    }),
  })
  .strip();

const endpointSchema = subscriptionSchema.shape.endpoint;

/**
 * Store this browser's push subscription against the signed-in user.
 *
 * Upserting on the endpoint keeps a re-subscribe from accumulating duplicates,
 * and re-points the subscription at the current user if two people share a
 * machine.
 */
export async function registerPushSubscription(
  subscription: unknown,
  userAgent?: string
): Promise<{ ok: boolean }> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false };

  const parsed = parseOrError(subscriptionSchema, subscription);
  if (!parsed.success) return { ok: false };
  const { endpoint, keys } = parsed.data;

  const agentParsed = parseOrError(optionalTextSchema(500), userAgent);
  const userAgentValue = agentParsed.success ? agentParsed.data : null;

  try {
    await prisma.pushSubscription.upsert({
      where: { endpoint },
      update: {
        userId: session.user.id,
        p256dh: keys.p256dh,
        auth: keys.auth,
        lastSeen: new Date(),
        userAgent: userAgentValue,
      },
      create: {
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
        userId: session.user.id,
        userAgent: userAgentValue,
      },
    });
    return { ok: true };
  } catch (error) {
    console.warn("[push] could not register subscription", error);
    return { ok: false };
  }
}

/** Called when a customer turns push off on this device. */
export async function unregisterPushSubscription(endpoint: string): Promise<void> {
  const session = await auth();
  if (!session?.user?.id) return;

  const parsed = parseOrError(endpointSchema, endpoint);
  if (!parsed.success) return;

  // Scoped by userId so one customer cannot unregister another's device.
  await prisma.pushSubscription
    .deleteMany({ where: { endpoint: parsed.data, userId: session.user.id } })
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
