"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateZoneDeliveryPromise } from "@/lib/actions/inventory";
import { formatQuickEta, QUICK_COMMERCE_ENABLED } from "@/lib/constants";


/**
 * Edit a zone's delivery promises.
 *
 * These are flat presets, not predictions — what the business commits to for
 * this area. Quick is a single minutes figure; Standard is a day range.
 */
export function ZoneDeliveryForm({
  zoneId,
  zoneName,
  quickEtaMinutes,
  standardEtaDaysMin,
  standardEtaDaysMax,
}: {
  zoneId: string;
  zoneName: string;
  quickEtaMinutes: number | null;
  standardEtaDaysMin: number;
  standardEtaDaysMax: number;
}) {
  const [open, setOpen] = useState(false);
  const [quick, setQuick] = useState(quickEtaMinutes?.toString() ?? "");
  const [daysMin, setDaysMin] = useState(standardEtaDaysMin.toString());
  const [daysMax, setDaysMax] = useState(standardEtaDaysMax.toString());
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const preview = quick.trim() ? formatQuickEta(Number(quick)) : "default (within 24 hours)";

  function save() {
    const quickMinutes = quick.trim() === "" ? null : Number(quick);
    if (quickMinutes !== null && (!Number.isInteger(quickMinutes) || quickMinutes <= 0)) {
      toast.error("Quick delivery must be a whole number of minutes");
      return;
    }

    const min = Number(daysMin);
    const max = Number(daysMax);
    if (!Number.isInteger(min) || !Number.isInteger(max) || min <= 0 || max < min) {
      toast.error("Standard delivery needs a valid day range");
      return;
    }

    startTransition(async () => {
      try {
        await updateZoneDeliveryPromise(zoneId, {
          quickEtaMinutes: quickMinutes,
          standardEtaDaysMin: min,
          standardEtaDaysMax: max,
        });
        toast.success("Delivery promise updated");
        setOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not save");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            Delivery promise
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delivery promise</DialogTitle>
          <DialogDescription>{zoneName}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {QUICK_COMMERCE_ENABLED && (
            <div className="space-y-2">
              <Label htmlFor="quick">Quick delivery (minutes)</Label>
              <Input
                id="quick"
                inputMode="numeric"
                placeholder="Leave blank for the 24-hour default"
                value={quick}
                onChange={(e) => setQuick(e.target.value.replace(/\D/g, ""))}
              />
              <p className="text-xs text-muted-foreground">
                Customers will see: <span className="font-medium">{preview}</span>
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="daysMin">Standard, from (days)</Label>
              <Input
                id="daysMin"
                inputMode="numeric"
                value={daysMin}
                onChange={(e) => setDaysMin(e.target.value.replace(/\D/g, ""))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="daysMax">Standard, to (days)</Label>
              <Input
                id="daysMax"
                inputMode="numeric"
                value={daysMax}
                onChange={(e) => setDaysMax(e.target.value.replace(/\D/g, ""))}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={save} disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
