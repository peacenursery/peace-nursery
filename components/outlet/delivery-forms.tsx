"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useCloseDialog } from "@/components/shared/action-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Switch } from "@/components/ui/switch";
import { requestAreaChange, setDeliveryFees, setOutletCod } from "@/lib/actions/outlet";

/**
 * Ask for a new delivery area or a change to one. It takes effect once the
 * platform approves it; a radius is drawn around the nursery itself.
 */
export function AreaRequestForm({
  slug,
  area,
}: {
  slug: string;
  area?: { id: string; name: string; pincodes: string[]; radiusKm: number | null; etaDaysMin: number; etaDaysMax: number };
}) {
  const [name, setName] = useState(area?.name ?? "");
  const [pincodes, setPincodes] = useState(area?.pincodes.join(", ") ?? "");
  const [radius, setRadius] = useState(area?.radiusKm?.toString() ?? "");
  const [min, setMin] = useState(String(area?.etaDaysMin ?? 1));
  const [max, setMax] = useState(String(area?.etaDaysMax ?? 2));
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const close = useCloseDialog();
  const id = `area-${area?.id ?? "new"}`;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        await requestAreaChange(slug, area?.id ?? null, {
          name,
          pincodes: pincodes.split(/[\s,]+/).filter(Boolean),
          radiusKm: radius ? Number(radius) : null,
          etaDaysMin: Number(min),
          etaDaysMax: Number(max),
        });
        toast.success("Sent for approval");
        close?.();
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not send the request");
      }
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-2">
        <Label htmlFor={`${id}-name`}>Area name</Label>
        <Input id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} required />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-pins`}>Pincodes</Label>
        <Input
          id={`${id}-pins`}
          value={pincodes}
          onChange={(e) => setPincodes(e.target.value)}
          placeholder="825301, 825302"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-radius`}>Or within (km of the nursery)</Label>
        <Input id={`${id}-radius`} inputMode="decimal" value={radius} onChange={(e) => setRadius(e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor={`${id}-min`}>Delivers in (days)</Label>
          <Input id={`${id}-min`} inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ""))} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-max`}>to</Label>
          <Input id={`${id}-max`} inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ""))} />
        </div>
      </div>
      <div className="sm:col-span-2">
        <Button type="submit" className="h-11 md:h-8" disabled={pending} aria-busy={pending}>
          <ButtonSpinner pending={pending} />
          {area ? "Ask to change this area" : "Ask for this area"}
        </Button>
      </div>
    </form>
  );
}

/** The outlet's own local delivery fee and free-delivery threshold. */
export function DeliveryFeesForm({ slug, fee, freeAbove }: { slug: string; fee: number | null; freeAbove: number | null }) {
  const [feeValue, setFee] = useState(fee?.toString() ?? "");
  const [free, setFree] = useState(freeAbove?.toString() ?? "");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        await setDeliveryFees(slug, { fee: Number(feeValue || 0), freeAbove: free ? Number(free) : null });
        toast.success("Delivery fees saved");
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not save the fees");
      }
    });
  }

  return (
    // Fields size the column, not their labels, so the button sits right after them.
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
      <div className="w-full space-y-2 sm:w-36">
        <Label htmlFor="fee">Delivery fee (₹)</Label>
        <Input id="fee" inputMode="decimal" value={feeValue} onChange={(e) => setFee(e.target.value)} required />
      </div>
      <div className="w-full space-y-2 sm:w-44">
        <Label htmlFor="free">Free delivery above (₹)</Label>
        <Input id="free" inputMode="decimal" placeholder="Never" value={free} onChange={(e) => setFree(e.target.value)} />
      </div>
      <Button type="submit" className="h-11 md:h-8" disabled={pending} aria-busy={pending}>
        <ButtonSpinner pending={pending} />
        Save fees
      </Button>
    </form>
  );
}

/** Whether this outlet's riders take cash on delivery. */
export function CodSwitch({ slug, enabled }: { slug: string; enabled: boolean }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <label className="flex min-h-11 items-center gap-3 text-sm md:min-h-8">
      <Switch
        checked={enabled}
        disabled={pending}
        onCheckedChange={(checked) =>
          startTransition(async () => {
            try {
              await setOutletCod(slug, checked);
              toast.success(checked ? "Cash on delivery on" : "Cash on delivery off");
              router.refresh();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Could not save");
            }
          })
        }
      />
      {enabled ? "On: delivery people collect cash or UPI at the door" : "Off: every order is paid online"}
    </label>
  );
}
