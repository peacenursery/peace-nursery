export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { getMyPlants, getAddablePurchasedPlants } from "@/lib/actions/plants";
import { Button } from "@/components/ui/button";
import { PlantCard } from "@/components/customer/plant-card";
import { AddPlantForm } from "@/components/customer/add-plant-form";
import { LeafMark } from "@/components/shared/leaf-mark";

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
    <div className="space-y-6">
        <div>
          <p className="pn-eyebrow text-pn-green-700">My plants</p>
          <h1 className="mt-3">What you are growing</h1>
          <p className="mt-3 text-muted-foreground">
            {active.length === 0
              ? "Tell us what you are growing and we will remind you when to water it."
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
          <div className="flex flex-col items-center rounded-3xl border border-dashed border-border py-16 text-center">
            <LeafMark className="size-10 text-pn-sage-400" strokeWidth={1.25} />
            <p className="mt-4 text-lg">No plants tracked yet</p>
            <p className="mt-1 max-w-xs text-sm text-muted-foreground">
              Add one above — anything you own, whether you bought it here or
              not.
            </p>
            <Button size="lg" className="mt-6" asChild>
              <Link href="/shop">Find something to grow</Link>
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
  );
}
