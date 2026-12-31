"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { ArrowRight, Droplet, Archive, ArchiveRestore, Leaf } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Badge } from "@/components/ui/badge";
import { archivePlant, logPlantCare } from "@/lib/actions/plants";
import { PLANT_CARE_ACTIONS } from "@/lib/constants";
import { errorText } from "@/lib/user-error";

export interface PlantCardData {
  id: string;
  nickname: string | null;
  wateringIntervalDays: number | null;
  lastWateredAt: Date | null;
  nextWaterAt: Date | null;
  acquiredAt: Date;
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
  const thirsty = status.overdue || status.tone === "due";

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
        const message = errorText(e, "Could not log that");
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
        const message = errorText(e, "Could not update");
        setError(message);
        toast.error(message);
      }
    });
  }

  return (
    <Card
      className={cn(
        "overflow-hidden p-0",
        plant.isArchived && "opacity-60"
      )}
    >
      <CardContent className="p-0">
        <div className="relative aspect-4/3 bg-pn-sage-100">
          {image ? (
            <Image
              src={image}
              alt={name}
              fill
              className="object-cover"
              sizes="(max-width: 640px) 100vw, 320px"
            />
          ) : (
            <div className="flex h-full items-center justify-center">
              <Leaf className="size-8 text-pn-sage-400" />
            </div>
          )}

          {/* Wording, not just a colour — "needs attention" has to survive
              being read aloud or seen by a colour-blind customer. */}
          {!plant.isArchived && (
            <span
              className={cn(
                "absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.6875rem] font-semibold shadow-pn-xs",
                thirsty
                  ? "bg-pn-gold-100 text-pn-warning-ink"
                  : "bg-pn-neutral-0/95 text-pn-green-700"
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "size-1.5 rounded-full",
                  thirsty ? "bg-pn-warning" : "bg-pn-green-500"
                )}
              />
              {thirsty ? "Needs water" : "Healthy"}
            </span>
          )}
        </div>

        <div className="p-4">
          <p className="truncate text-base font-semibold">{name}</p>
          {plant.product && plant.nickname && (
            <p className="truncate text-xs text-muted-foreground">
              {plant.product.name}
            </p>
          )}

          <p className="mt-1 text-xs text-muted-foreground">
            Added{" "}
            {plant.acquiredAt.toLocaleDateString("en-IN", {
              month: "long",
              year: "numeric",
            })}
          </p>

          {/* Icon + text together, never colour alone. */}
          <Badge
            variant={status.tone === "overdue" ? "destructive" : "outline"}
            className="mt-3 gap-1"
          >
            <Droplet className="size-3" />
            {status.label}
          </Badge>

          {plant.product && (
            <Link
              href={`/shop/${plant.product.slug}`}
              className="mt-3 flex items-center gap-1 text-sm font-medium text-primary"
            >
              Care guide
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          )}

          {error && <p className="mt-1 text-xs text-destructive">{error}</p>}

          <div className="mt-4 flex flex-wrap gap-2">
            {!plant.isArchived && (
              <Button size="sm" onClick={water} disabled={pending} aria-busy={pending}>
                <ButtonSpinner pending={pending}>
                  <Droplet data-icon="inline-start" />
                </ButtonSpinner>
                {pending ? "Saving…" : "Watered"}
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={toggleArchive}
              disabled={pending}
              aria-busy={pending}
            >
              <ButtonSpinner pending={pending}>
                {plant.isArchived ? (
                  <ArchiveRestore data-icon="inline-start" />
                ) : (
                  <Archive data-icon="inline-start" />
                )}
              </ButtonSpinner>
              {plant.isArchived ? "Restore" : "Archive"}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
