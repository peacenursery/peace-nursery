"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { addPlant } from "@/lib/actions/plants";
import {
  MAX_WATERING_INTERVAL_DAYS,
  MIN_WATERING_INTERVAL_DAYS,
} from "@/lib/constants";
import { errorText } from "@/lib/user-error";

export interface AddablePlant {
  id: string;
  name: string;
  wateringIntervalDays: number | null;
}

/**
 * Two ways in: pick something already delivered, or name a plant by hand for
 * one bought elsewhere. The second path matters — the reminders are the
 * reason to come back, and only offering them on our own orders would waste
 * the feature on the people most worth winning.
 */
export function AddPlantForm({ purchased }: { purchased: AddablePlant[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [nickname, setNickname] = useState("");
  const [interval, setIntervalDays] = useState("7");
  const [error, setError] = useState<string | null>(null);

  function addFromPurchase(product: AddablePlant) {
    setError(null);
    startTransition(async () => {
      try {
        await addPlant({ productId: product.id });
        toast.success(`${product.name} added to your plants`);
        router.refresh();
      } catch (e) {
        const message = errorText(e, "Could not add that");
        setError(message);
        toast.error(message);
      }
    });
  }

  function addByHand() {
    setError(null);
    const name = nickname.trim();
    if (!name) {
      setError("Give your plant a name");
      return;
    }
    const days = Number(interval);
    startTransition(async () => {
      try {
        await addPlant({
          nickname: name,
          wateringIntervalDays: Number.isFinite(days) ? days : null,
        });
        toast.success(`${name} added to your plants`);
        setNickname("");
        setOpen(false);
        router.refresh();
      } catch (e) {
        const message = errorText(e, "Could not add that");
        setError(message);
        toast.error(message);
      }
    });
  }

  return (
    <div className="space-y-4">
      {purchased.length > 0 && (
        <Card>
          <CardContent className="p-4">
            <p className="text-sm font-medium">From your delivered orders</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              We&apos;ll set the watering schedule from the care guide.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {purchased.map((p) => (
                <Button
                  key={p.id}
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => addFromPurchase(p)}
                >
                  <Plus data-icon="inline-start" />
                  {p.name}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {open ? (
        <Card>
          <CardContent className="space-y-3 p-4">
            <div className="space-y-1.5">
              <Label htmlFor="plant-nickname">Plant name</Label>
              <Input
                id="plant-nickname"
                aria-required="true"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="The fern by the window"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plant-interval">Water every (days)</Label>
              <Input
                id="plant-interval"
                type="number"
                inputMode="numeric"
                min={MIN_WATERING_INTERVAL_DAYS}
                max={MAX_WATERING_INTERVAL_DAYS}
                value={interval}
                onChange={(e) => setIntervalDays(e.target.value)}
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex gap-2">
              <Button onClick={addByHand} disabled={pending} aria-busy={pending}>
                <ButtonSpinner pending={pending} />
                {pending ? "Adding…" : "Add plant"}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setOpen(false);
                  setError(null);
                }}
                disabled={pending}
              >
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Button variant="outline" size="lg" onClick={() => setOpen(true)}>
          <Plus data-icon="inline-start" />
          Add a plant yourself
        </Button>
      )}
    </div>
  );
}
