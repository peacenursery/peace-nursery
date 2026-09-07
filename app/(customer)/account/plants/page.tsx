export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import Link from "next/link";
import { Droplets } from "lucide-react";
import { auth } from "@/lib/auth";
import { getMyPlants, getAddablePurchasedPlants } from "@/lib/actions/plants";
import { Button } from "@/components/ui/button";
import { PlantCard } from "@/components/customer/plant-card";
import { AddPlantForm } from "@/components/customer/add-plant-form";
import { LeafMark } from "@/components/shared/leaf-mark";

export const metadata = { title: "My Plants" };

type Plant = Awaited<ReturnType<typeof getMyPlants>>[number];

/** The card shape PlantCard wants, from the row getMyPlants returns. */
function toCardPlant(plant: Plant) {
  return {
    id: plant.id,
    nickname: plant.nickname,
    wateringIntervalDays: plant.wateringIntervalDays,
    lastWateredAt: plant.lastWateredAt,
    nextWaterAt: plant.nextWaterAt,
    acquiredAt: plant.acquiredAt,
    isArchived: plant.isArchived,
    product: plant.product
      ? {
          name: plant.product.name,
          slug: plant.product.slug,
          media: plant.product.media.map((m) => ({ url: m.url })),
        }
      : null,
  };
}

/** "Overdue", "Today", "In 3 days" — the only three answers that change behaviour. */
function dueLabel(nextWaterAt: Date, now: Date): string {
  const days = Math.round(
    (nextWaterAt.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)
  );
  if (days < 0) return `${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} overdue`;
  if (days === 0) return "Water today";
  if (days === 1) return "Tomorrow";
  return `In ${days} days`;
}

export default async function PlantsPage() {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const [plants, purchased] = await Promise.all([
    getMyPlants(),
    getAddablePurchasedPlants(),
  ]);

  const now = new Date();
  const active = plants.filter((p) => !p.isArchived);
  const archived = plants.filter((p) => p.isArchived);
  const dueCount = active.filter(
    (p) => p.nextWaterAt !== null && p.nextWaterAt <= now
  ).length;

  // The care rail is the reason to open this page at all: the three plants
  // closest to needing something, soonest first, overdue ones included.
  const upcoming = active
    .filter((p): p is Plant & { nextWaterAt: Date } => p.nextWaterAt !== null)
    .sort((a, b) => a.nextWaterAt.getTime() - b.nextWaterAt.getTime())
    .slice(0, 3);

  return (
    <div className="space-y-8">
      <div>
        <p className="pn-eyebrow text-pn-green-700">My plants</p>
        <h1 className="pn-editorial mt-3 text-3xl leading-tight md:text-4xl">
          My living sanctuary
        </h1>
        <p className="mt-3 text-muted-foreground">
          {active.length === 0
            ? "Tell us what you are growing and we will remind you when to water it."
            : dueCount > 0
              ? `${dueCount} of your ${active.length} plants ${dueCount === 1 ? "needs" : "need"} water.`
              : `All ${active.length} of your plants are watered.`}
        </p>
      </div>

      {upcoming.length > 0 && (
        <section className="rounded-3xl bg-pn-sage-50 p-5 ring-1 ring-foreground/8">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Droplets className="size-4 text-pn-green-700" aria-hidden />
            Upcoming care
          </h2>

          <ul className="mt-4 grid gap-3 sm:grid-cols-3">
            {upcoming.map((plant) => {
              const overdue = plant.nextWaterAt <= now;
              return (
                <li
                  key={plant.id}
                  className="flex items-center gap-3 rounded-2xl bg-pn-neutral-0 px-4 py-3 ring-1 ring-foreground/8"
                >
                  <span
                    aria-hidden
                    className={`size-2 shrink-0 rounded-full ${
                      overdue ? "bg-pn-danger" : "bg-pn-green-500"
                    }`}
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">
                      {plant.nickname ?? plant.product?.name ?? "Your plant"}
                    </span>
                    <span
                      className={`block text-xs ${
                        overdue ? "text-pn-danger-ink" : "text-muted-foreground"
                      }`}
                    >
                      {dueLabel(plant.nextWaterAt, now)}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <AddPlantForm
        purchased={purchased.map((p) => ({
          id: p.id,
          name: p.name,
          wateringIntervalDays: p.wateringIntervalDays,
        }))}
      />

      {plants.length === 0 ? (
        <div className="flex flex-col items-center rounded-3xl border border-dashed border-border py-16 text-center">
          <LeafMark className="size-10 text-pn-sage-400" strokeWidth={1.25} />
          <p className="mt-4 text-lg">No plants tracked yet</p>
          <p className="mt-1 max-w-xs text-sm text-muted-foreground">
            Add one above — anything you own, whether you bought it here or not.
          </p>
          <Button size="lg" className="mt-6" asChild>
            <Link href="/shop">Find something to grow</Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-8">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {active.map((plant) => (
              <PlantCard key={plant.id} plant={toCardPlant(plant)} />
            ))}

            {/* Sits in the grid rather than above it: once someone has plants,
                "add another" belongs at the end of the collection, not in
                front of it. */}
            <Link
              href="/shop"
              className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-pn-sage-400 p-6 text-center transition-colors hover:bg-pn-sage-50"
            >
              <span className="flex size-11 items-center justify-center rounded-full bg-pn-green-600 text-pn-neutral-0">
                <LeafMark className="size-5" />
              </span>
              <span className="text-sm font-medium">Add a plant</span>
              <span className="max-w-[16rem] text-xs text-muted-foreground">
                Anything you own counts — bought here or not.
              </span>
            </Link>
          </div>

          {archived.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-medium text-muted-foreground">
                Archived ({archived.length})
              </h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {archived.map((plant) => (
                  <PlantCard key={plant.id} plant={toCardPlant(plant)} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
