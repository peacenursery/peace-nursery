import "server-only";
import { prisma } from "@/lib/prisma";
import { createNotification } from "@/lib/actions/in-app-notifications";

/**
 * Watering reminders for My Plants.
 *
 * Called by the scheduler (app/api/cron/plant-care), never from a request
 * path — a reminder sweep on a page render would fire duplicates for every
 * concurrent visitor.
 */

/** Don't let one enormous sweep run unbounded; the next tick picks up the rest. */
const MAX_PER_RUN = 500;

export interface PlantCareSweepResult {
  due: number;
  notified: number;
  skippedByPreference: number;
}

export async function sweepPlantCareReminders(
  now = new Date()
): Promise<PlantCareSweepResult> {
  const duePlants = await prisma.userPlant.findMany({
    where: { isArchived: false, nextWaterAt: { not: null, lte: now } },
    orderBy: { nextWaterAt: "asc" },
    take: MAX_PER_RUN,
    select: {
      id: true,
      userId: true,
      nickname: true,
      wateringIntervalDays: true,
      product: { select: { name: true } },
    },
  });

  if (duePlants.length === 0) {
    return { due: 0, notified: 0, skippedByPreference: 0 };
  }

  // One query for every relevant preference rather than one per plant.
  // A user with no preference row has never opted out, and the column
  // defaults to true, so absence means "send it".
  const preferences = await prisma.notificationPreference.findMany({
    where: { userId: { in: [...new Set(duePlants.map((p) => p.userId))] } },
    select: { userId: true, plantCare: true },
  });
  const optedOut = new Set(
    preferences.filter((p) => !p.plantCare).map((p) => p.userId)
  );

  let notified = 0;
  let skippedByPreference = 0;

  for (const plant of duePlants) {
    const name = plant.nickname ?? plant.product?.name ?? "Your plant";

    if (optedOut.has(plant.userId)) {
      skippedByPreference += 1;
    } else {
      await createNotification({
        userId: plant.userId,
        type: "PLANT_CARE",
        title: `${name} needs water`,
        message: "Tap to log it once you've watered.",
        link: `/account/plants/${plant.id}`,
      });
      notified += 1;
    }

    // Push the due date forward even when the customer has opted out of the
    // notification, otherwise an opted-out plant stays permanently "due" and
    // is re-read by every sweep for the rest of time.
    await prisma.userPlant.update({
      where: { id: plant.id },
      data: {
        nextWaterAt: plant.wateringIntervalDays
          ? new Date(
              now.getTime() + plant.wateringIntervalDays * 24 * 60 * 60 * 1000
            )
          : null,
      },
    });
  }

  return { due: duePlants.length, notified, skippedByPreference };
}
