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
  // Staff portals (admin, outlet).
  "NEW_ORDER",
  "DELIVERY",
  "WITHDRAWAL",
  "MESSAGE",
  "APPROVAL",
  "STOCK",
] as const;

/** A quick-action button on a notification: an in-app path, never a URL elsewhere. */
export type NotificationAction = { label: string; href: string };
const actionSchema = z
  .object({
    label: textSchema(40, "Action label"),
    href: z.string().trim().max(500).refine((v) => v.startsWith("/") && !v.startsWith("//"), "Actions link inside the app"),
  })
  .strip();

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
    actions: z.array(actionSchema).max(3).optional(),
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
  /** Up to three buttons, e.g. [{ label: "Review & pay", href: "/admin/finance" }]. */
  actions?: NotificationAction[];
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
        ...(fields.actions?.length ? { actions: fields.actions } : {}),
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

type StaffNotice = {
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  actions?: NotificationAction[];
};

/** "resource:action" → the users who hold it through a role, platform or outlet. */
function holders(permission: string) {
  const [resource, action] = permission.split(":");
  return { role: { rolePermissions: { some: { permission: { resource, action } } } } };
}

/**
 * Tell every Peace Nursery staff member who can act on it: everyone whose
 * platform role grants `permission` ("finance:update", "order:read", …).
 * SUPER_ADMIN holds every permission, so it always hears. `except` skips the
 * person who caused it. Never throws.
 */
export async function notifyStaff(permission: string, notice: StaffNotice, except?: string | null) {
  try {
    const members = await prisma.membership.findMany({
      where: { outletId: null, role: { scope: "PLATFORM", ...holders(permission).role } },
      select: { userId: true },
    });
    for (const userId of new Set(members.map((m) => m.userId))) {
      if (userId !== except) await createNotification({ userId, ...notice });
    }
  } catch (error) {
    console.warn("[notifications] staff fan-out failed", permission, error);
  }
}

/**
 * Tell an outlet's team: everyone at that outlet whose role grants
 * `permission` ("outlet_order:read", …), or the whole team when it's null.
 * Never throws.
 */
export async function notifyOutletTeam(
  outletId: string,
  permission: string | null,
  notice: StaffNotice,
  except?: string | null
) {
  try {
    const members = await prisma.membership.findMany({
      where: { outletId, ...(permission ? holders(permission) : {}) },
      select: { userId: true },
    });
    for (const userId of new Set(members.map((m) => m.userId))) {
      if (userId !== except) await createNotification({ userId, ...notice });
    }
  } catch (error) {
    console.warn("[notifications] outlet fan-out failed", outletId, permission, error);
  }
}
