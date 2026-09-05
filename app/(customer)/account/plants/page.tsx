export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { getMyPlants, getAddablePurchasedPlants } from "@/lib/actions/plants";
import { Button } from "@/components/ui/button";
import { PlantCard } from "@/components/customer/plant-card";
import { AddPlantForm } from "@/components/customer/add-plant-form";
import { Leaf } from "lucide-react";

export const metadata = { title: "My Plants" };

export default async function PlantsPage() {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const [plants, purchased] = await Promise.all([
    getMyPlants(),
    getAddablePurchasedPlants(),
  ]);

  const active = plants.filter((p) => !p.isArchived);
  const archived = plants.filter((p) => p.isArchived);
  const dueCount = active.filter(
    (p) => p.nextWaterAt !== null && p.nextWaterAt <= new Date()
  ).length;

  return (
    <section className="py-10">
      <div className="pn-container space-y-6">
        <div>
          <h1 className="font-display text-2xl font-semibold">My Plants</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {active.length === 0
              ? "Track what you're growing and we'll remind you when to water."
              : dueCount > 0
                ? `${dueCount} of your ${active.length} plants ${dueCount === 1 ? "needs" : "need"} water.`
                : `All ${active.length} of your plants are watered.`}
          </p>
        </div>

        <AddPlantForm
          purchased={purchased.map((p) => ({
            id: p.id,
            name: p.name,
            wateringIntervalDays: p.wateringIntervalDays,
          }))}
        />

        {plants.length === 0 ? (
          <div className="flex flex-col items-center py-16 text-center">
            <Leaf className="size-16 text-muted-foreground" />
            <p className="mt-4 font-medium">No plants yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Add one above, or find something to grow.
            </p>
            <Button className="mt-6" asChild>
              <Link href="/shop">Browse the shop</Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2">
              {active.map((plant) => (
                <PlantCard
                  key={plant.id}
                  plant={{
                    id: plant.id,
                    nickname: plant.nickname,
                    wateringIntervalDays: plant.wateringIntervalDays,
                    lastWateredAt: plant.lastWateredAt,
                    nextWaterAt: plant.nextWaterAt,
                    isArchived: plant.isArchived,
                    product: plant.product
                      ? {
                          name: plant.product.name,
                          slug: plant.product.slug,
                          media: plant.product.media.map((m) => ({ url: m.url })),
                        }
                      : null,
                  }}
                />
              ))}
            </div>

            {archived.length > 0 && (
              <div className="space-y-3">
                <h2 className="text-sm font-medium text-muted-foreground">
                  Archived ({archived.length})
                </h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  {archived.map((plant) => (
                    <PlantCard
                      key={plant.id}
                      plant={{
                        id: plant.id,
                        nickname: plant.nickname,
                        wateringIntervalDays: plant.wateringIntervalDays,
                        lastWateredAt: plant.lastWateredAt,
                        nextWaterAt: plant.nextWaterAt,
                        isArchived: plant.isArchived,
                        product: plant.product
                          ? {
                              name: plant.product.name,
                              slug: plant.product.slug,
                              media: plant.product.media.map((m) => ({ url: m.url })),
                            }
                          : null,
                      }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
