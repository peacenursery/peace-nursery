import "server-only";
import { nudge } from "@/lib/realtime";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { sendPushToUser } from "@/lib/push";
import { idSchema, optionalTextSchema, parseOrError, textSchema } from "@/lib/validation";

/*
 * Lives outside lib/actions on purpose: everything exported from a
 * "use server" file is an endpoint any browser can POST to, and this takes
 * the recipient as an argument — as an action it let anyone send any user a
 * notification and a push.
 */

const NOTIFICATION_TYPES = [
  "ORDER_UPDATE",
  "PAYMENT",
  "RETURN_UPDATE",
  "PROMOTION",
  "PLANT_CARE",
  "SYSTEM",
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

const createNotificationSchema = z
  .object({
    userId: idSchema,
    type: z.enum(NOTIFICATION_TYPES, {
      message: "That notification type is not valid",
    }),
    title: textSchema(200, "Title"),
    message: textSchema(2_000, "Message"),
    link: optionalTextSchema(500).optional(),
  })
  .strip();

/**
 * Create a notification for a user.
 *
 * Server-internal: called from order/payment/return flows, so it takes an
 * explicit userId rather than reading the session — the acting user (an
 * admin changing an order status) is not the recipient.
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
  const parsed = parseOrError(createNotificationSchema, input ?? {});
  if (!parsed.success) {
    console.warn("[notifications] invalid input", parsed.error);
    return;
  }

  try {
    const fields = parsed.data;
    await prisma.notification.create({
      data: {
        userId: fields.userId,
        type: fields.type,
        title: fields.title,
        message: fields.message,
        link: fields.link ?? undefined,
      },
    });

    // Push mirrors the bell rather than being triggered separately, so the
    // two can never disagree about what a customer was told. sendPushToUser
    // no-ops when the user has no registered device and never throws.
    await sendPushToUser(fields.userId, {
      title: fields.title,
      body: fields.message,
      link: fields.link ?? undefined,
    });

    revalidatePath("/account");
    await nudge(fields.userId, "notification");
  } catch (error) {
    console.warn("[notifications] failed to create", parsed.data.type, error);
  }
}
