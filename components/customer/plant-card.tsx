"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Droplet, Archive, ArchiveRestore, Leaf } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { archivePlant, logPlantCare } from "@/lib/actions/plants";
import { PLANT_CARE_ACTIONS } from "@/lib/constants";

export interface PlantCardData {
  id: string;
  nickname: string | null;
  wateringIntervalDays: number | null;
  lastWateredAt: Date | null;
  nextWaterAt: Date | null;
  isArchived: boolean;
  product: { name: string; slug: string; media: { url: string }[] } | null;
}

/**
 * Describe the watering state in words, not just colour — a red dot alone
 * tells a colour-blind customer nothing.
 */
function waterStatus(nextWaterAt: Date | null, isArchived: boolean) {
  if (isArchived) return { label: "Archived", tone: "muted" as const, overdue: false };
  if (!nextWaterAt) return { label: "No reminders", tone: "muted" as const, overdue: false };

  const days = Math.round(
    (new Date(nextWaterAt).getTime() - Date.now()) / 86_400_000
  );
  if (days < 0) {
    return {
      label: `Water now — ${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} overdue`,
      tone: "overdue" as const,
      overdue: true,
    };
  }
  if (days === 0) return { label: "Water today", tone: "due" as const, overdue: false };
  return {
    label: `Water in ${days} day${days === 1 ? "" : "s"}`,
    tone: "ok" as const,
    overdue: false,
  };
}

export function PlantCard({ plant }: { plant: PlantCardData }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const name = plant.nickname ?? plant.product?.name ?? "Unnamed plant";
  const image = plant.product?.media?.[0]?.url;
  const status = waterStatus(plant.nextWaterAt, plant.isArchived);

  function water() {
    setError(null);
    startTransition(async () => {
      try {
        await logPlantCare({
          plantId: plant.id,
          action: PLANT_CARE_ACTIONS.WATERED,
        });
        toast.success(`Logged watering for ${name}`);
        router.refresh();
      } catch (e) {
        const message = e instanceof Error ? e.message : "Could not log that";
        setError(message);
        toast.error(message);
      }
    });
  }

  function toggleArchive() {
    setError(null);
    startTransition(async () => {
      try {
        await archivePlant(plant.id, !plant.isArchived);
        toast.success(plant.isArchived ? `${name} restored` : `${name} archived`);
        router.refresh();
      } catch (e) {
        const message = e instanceof Error ? e.message : "Could not update";
        setError(message);
        toast.error(message);
      }
    });
  }

  return (
    <Card className={plant.isArchived ? "opacity-60" : undefined}>
      <CardContent className="flex gap-4 p-4">
        <div className="relative size-20 shrink-0 overflow-hidden rounded-lg bg-muted">
          {image ? (
            <Image src={image} alt={name} fill className="object-cover" sizes="80px" />
          ) : (
            <div className="flex h-full items-center justify-center">
              <Leaf className="size-7 text-muted-foreground" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{name}</p>
          {plant.product && plant.nickname && (
            <p className="truncate text-xs text-muted-foreground">
              {plant.product.name}
            </p>
          )}

          {/* Icon + text together, never colour alone. */}
          <Badge
            variant={status.tone === "overdue" ? "destructive" : "outline"}
            className="mt-1.5 gap-1"
          >
            <Droplet className="size-3" />
            {status.label}
          </Badge>

          {plant.wateringIntervalDays && (
            <p className="mt-1 text-xs text-muted-foreground">
              Every {plant.wateringIntervalDays} day
              {plant.wateringIntervalDays === 1 ? "" : "s"}
            </p>
          )}

          {error && <p className="mt-1 text-xs text-destructive">{error}</p>}

          <div className="mt-2 flex flex-wrap gap-2">
            {!plant.isArchived && (
              <Button size="sm" onClick={water} disabled={pending}>
                <Droplet data-icon="inline-start" />
                {pending ? "Saving…" : "Watered"}
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={toggleArchive}
              disabled={pending}
            >
              {plant.isArchived ? (
                <>
                  <ArchiveRestore data-icon="inline-start" />
                  Restore
                </>
              ) : (
                <>
                  <Archive data-icon="inline-start" />
                  Archive
                </>
              )}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
