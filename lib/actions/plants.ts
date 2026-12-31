"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { istDayStart } from "@/lib/datetime";
import { revalidatePath } from "next/cache";
import {
  MAX_WATERING_INTERVAL_DAYS,
  MIN_WATERING_INTERVAL_DAYS,
  ORDER_STATUSES,
  PLANT_CARE_ACTIONS,
  isPlantCareAction,
} from "@/lib/constants";
import {
  idSchema,
  optionalTextSchema,
  parseOrThrow,
} from "@/lib/validation";
import { UserError } from "@/lib/user-error";

const PLANT_CARE_ACTION_VALUES = Object.values(PLANT_CARE_ACTIONS) as [
  string,
  ...string[],
];

const wateringIntervalInputSchema = z
  .union([z.number(), z.null()])
  .refine(
    (v) => v === null || (Number.isFinite(v) && v >= 0 && v <= MAX_WATERING_INTERVAL_DAYS * 2),
    "That watering interval is not valid",
  )
  .optional();

const addPlantSchema = z
  .object({
    productId: idSchema.optional(),
    nickname: optionalTextSchema(120).optional(),
    wateringIntervalDays: wateringIntervalInputSchema,
    notes: optionalTextSchema(2_000).optional(),
    imageKey: optionalTextSchema(512).optional(),
  })
  .strip();

const updatePlantSchema = z
  .object({
    nickname: optionalTextSchema(120).optional(),
    wateringIntervalDays: wateringIntervalInputSchema,
    notes: optionalTextSchema(2_000).optional(),
    imageKey: optionalTextSchema(512).optional(),
  })
  .strip();

const logPlantCareSchema = z
  .object({
    plantId: idSchema,
    action: z.enum(PLANT_CARE_ACTION_VALUES, {
      message: "Unknown care action",
    }),
    note: optionalTextSchema(2_000).optional(),
  })
  .strip();

/**
 * My Plants — the customer's own collection and its care schedule.
 *
 * Every read and write scopes by the session user id **in the WHERE clause**
 * rather than fetching and then comparing, so a guessed plant id returns
 * nothing rather than someone else's plant.
 */

/** Clamp a customer-supplied interval, or null for "no reminders". */
function normaliseInterval(days: number | null | undefined): number | null {
  if (days === null || days === undefined) return null;
  if (!Number.isFinite(days)) return null;
  const rounded = Math.round(days);
  if (rounded < MIN_WATERING_INTERVAL_DAYS) return MIN_WATERING_INTERVAL_DAYS;
  if (rounded > MAX_WATERING_INTERVAL_DAYS) return MAX_WATERING_INTERVAL_DAYS;
  return rounded;
}

function addDays(from: Date, days: number): Date {
  const next = new Date(from);
  next.setDate(next.getDate() + days);
  return next;
}

/** The signed-in customer's plants, newest first, active before archived. */
export async function getMyPlants() {
  const session = await auth();
  if (!session?.user?.id) return [];

  return prisma.userPlant.findMany({
    where: { userId: session.user.id },
    include: {
      product: {
        select: {
          name: true,
          slug: true,
          careGuide: true,
          media: { where: { isPrimary: true }, take: 1 },
        },
      },
      careLog: { orderBy: { createdAt: "desc" }, take: 5 },
    },
    orderBy: [{ isArchived: "asc" }, { nextWaterAt: "asc" }, { createdAt: "desc" }],
  });
}

/**
 * How many plants want water right now.
 *
 * Feeds the badge on the account sidebar, which runs on every account page —
 * so it is a count, not a fetch of every plant to filter in JavaScript. Uses
 * the denormalised nextWaterAt for the same reason the reminder sweep does:
 * one indexed range scan.
 */
export async function getPlantsDueCount(): Promise<number> {
  const session = await auth();
  if (!session?.user?.id) return 0;

  return prisma.userPlant.count({
    where: {
      userId: session.user.id,
      isArchived: false,
      // Any time today (India) counts, the same as the plants page.
      nextWaterAt: { lt: istDayStart(Date.now(), -1) },
    },
  });
}

export async function getMyPlant(plantId: string) {
  const session = await auth();
  if (!session?.user?.id) return null;

  const id = parseOrThrow(idSchema, plantId);
  return prisma.userPlant.findFirst({
    where: { id, userId: session.user.id },
    include: {
      product: {
        select: {
          name: true,
          slug: true,
          careGuide: true,
          wateringIntervalDays: true,
          media: { where: { isPrimary: true }, take: 1 },
        },
      },
      careLog: { orderBy: { createdAt: "desc" } },
    },
  });
}

/**
 * Plants the customer has bought and delivered but not yet added, so the
 * "add from your orders" picker doesn't offer the same plant twice.
 *
 * Only DELIVERED orders: offering to track a plant that hasn't arrived is
 * a reminder to water something that isn't there yet.
 */
export async function getAddablePurchasedPlants() {
  const session = await auth();
  if (!session?.user?.id) return [];
  const userId = session.user.id;

  const [items, existing] = await Promise.all([
    prisma.orderItem.findMany({
      where: {
        order: { userId, status: ORDER_STATUSES.DELIVERED },
        // Only things that are actually plants — a pot has no watering schedule.
        variant: { product: { wateringIntervalDays: { not: null } } },
      },
      select: {
        id: true,
        variant: {
          select: {
            product: {
              select: {
                id: true,
                name: true,
                slug: true,
                wateringIntervalDays: true,
                media: { where: { isPrimary: true }, take: 1 },
              },
            },
          },
        },
      },
    }),
    prisma.userPlant.findMany({
      where: { userId, isArchived: false },
      select: { productId: true },
    }),
  ]);

  const alreadyTracked = new Set(
    existing.map((p) => p.productId).filter((id): id is string => id !== null)
  );

  // One entry per product, not per order line: buying the same fern twice
  // should offer it once, and the customer can add a second copy by hand.
  const seen = new Set<string>();
  const addable = [];
  for (const item of items) {
    const product = item.variant.product;
    if (alreadyTracked.has(product.id) || seen.has(product.id)) continue;
    seen.add(product.id);
    addable.push(product);
  }
  return addable;
}

export async function addPlant(input: {
  productId?: string;
  nickname?: string;
  wateringIntervalDays?: number | null;
  notes?: string;
  imageKey?: string;
}) {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Not authenticated");
  const userId = session.user.id;

  const fields = parseOrThrow(addPlantSchema, input ?? {});
  const nickname = fields.nickname;

  let interval = normaliseInterval(fields.wateringIntervalDays);
  if (fields.productId) {
    const product = await prisma.product.findUnique({
      where: { id: fields.productId },
      select: { id: true, wateringIntervalDays: true },
    });
    if (!product) throw new UserError("Product not found");
    // Seed the schedule from the catalogue when the customer didn't set one.
    if (fields.wateringIntervalDays === undefined) {
      interval = normaliseInterval(product.wateringIntervalDays);
    }
  } else if (!nickname) {
    // A plant with neither a product nor a name is unidentifiable in a list.
    throw new UserError("Give your plant a name");
  }

  const now = new Date();
  const plant = await prisma.userPlant.create({
    data: {
      userId,
      productId: fields.productId ?? null,
      nickname,
      wateringIntervalDays: interval,
      notes: fields.notes ?? null,
      imageKey: fields.imageKey ?? null,
      // Start the clock at adoption, not at zero — a plant added today is not
      // already overdue.
      lastWateredAt: null,
      nextWaterAt: interval ? addDays(now, interval) : null,
    },
  });

  revalidatePath("/account/plants");
  return plant;
}

export async function updatePlant(
  plantId: string,
  data: {
    nickname?: string | null;
    wateringIntervalDays?: number | null;
    notes?: string | null;
    imageKey?: string | null;
  }
) {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Not authenticated");

  const id = parseOrThrow(idSchema, plantId);
  const fields = parseOrThrow(updatePlantSchema, data ?? {});

  const existing = await prisma.userPlant.findFirst({
    where: { id, userId: session.user.id },
    select: { id: true, lastWateredAt: true, wateringIntervalDays: true },
  });
  if (!existing) throw new UserError("Plant not found");

  const intervalGiven = fields.wateringIntervalDays !== undefined;
  const interval = intervalGiven
    ? normaliseInterval(fields.wateringIntervalDays)
    : existing.wateringIntervalDays;

  await prisma.userPlant.update({
    where: { id: existing.id },
    data: {
      ...(fields.nickname !== undefined ? { nickname: fields.nickname } : {}),
      ...(fields.notes !== undefined ? { notes: fields.notes } : {}),
      ...(fields.imageKey !== undefined ? { imageKey: fields.imageKey } : {}),
      ...(intervalGiven
        ? {
            wateringIntervalDays: interval,
            // Re-anchor the next reminder on the new interval, measured from
            // the last watering — changing "every 7 days" to "every 3" should
            // take effect now, not after the old 7 days elapse.
            nextWaterAt: interval
              ? addDays(existing.lastWateredAt ?? new Date(), interval)
              : null,
          }
        : {}),
    },
  });

  revalidatePath("/account/plants");
  revalidatePath(`/account/plants/${id}`);
}

export async function logPlantCare(input: {
  plantId: string;
  action: string;
  note?: string;
}) {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Not authenticated");

  const fields = parseOrThrow(logPlantCareSchema, input ?? {});
  if (!isPlantCareAction(fields.action)) {
    throw new UserError(`Unknown care action: ${fields.action}`);
  }

  const plant = await prisma.userPlant.findFirst({
    where: { id: fields.plantId, userId: session.user.id },
    select: { id: true, wateringIntervalDays: true },
  });
  if (!plant) throw new UserError("Plant not found");

  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.plantCareLog.create({
      data: {
        userPlantId: plant.id,
        action: fields.action,
        note: fields.note ?? null,
      },
    });

    // Only watering moves the watering clock. Logging a repot should not
    // silently buy the plant another week without water.
    if (fields.action === PLANT_CARE_ACTIONS.WATERED) {
      await tx.userPlant.update({
        where: { id: plant.id },
        data: {
          lastWateredAt: now,
          nextWaterAt: plant.wateringIntervalDays
            ? addDays(now, plant.wateringIntervalDays)
            : null,
        },
      });
    }
  });

  revalidatePath("/account/plants");
  revalidatePath(`/account/plants/${fields.plantId}`);
}

/**
 * Archive rather than delete: the care log is the customer's own record of
 * a plant they had, and a plant that died is still something they may want
 * to look back on. Archived plants stop generating reminders.
 */
export async function archivePlant(plantId: string, archived = true) {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Not authenticated");

  const id = parseOrThrow(idSchema, plantId);
  const isArchived = parseOrThrow(z.boolean(), archived);

  const plant = await prisma.userPlant.findFirst({
    where: { id, userId: session.user.id },
    select: { id: true, wateringIntervalDays: true, lastWateredAt: true },
  });
  if (!plant) throw new UserError("Plant not found");

  await prisma.userPlant.update({
    where: { id: plant.id },
    data: {
      isArchived,
      // Archiving clears the due date so the sweep skips it; un-archiving has
      // to put one back, or the plant returns permanently silent.
      nextWaterAt: isArchived
        ? null
        : plant.wateringIntervalDays
          ? addDays(
              plant.lastWateredAt ?? new Date(),
              plant.wateringIntervalDays
            )
          : null,
    },
  });

  revalidatePath("/account/plants");
}
