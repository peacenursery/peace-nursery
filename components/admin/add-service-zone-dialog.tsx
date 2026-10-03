"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { ButtonSpinner } from "@/components/ui/loaders";
import { createServiceZone } from "@/lib/actions/inventory";
import { QUICK_COMMERCE_ENABLED } from "@/lib/constants";

/** Sentinel — a Select item cannot carry an empty value (see category-dialog). */
const NO_LOCATION = "__none__";

/**
 * Create a service zone.
 *
 * The zones tab could edit and regenerate zones but never make one — the seed
 * was the only way a zone came into existence. Centre point and radius are
 * optional here: fill them and coverage is generated on save, leave them and
 * the zone starts empty for the operator to draw on the map.
 */
export function AddServiceZoneDialog({
  locations,
}: {
  locations: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [region, setRegion] = useState("");
  const [pincodes, setPincodes] = useState("");
  const [locationId, setLocationId] = useState(NO_LOCATION);
  const [deliveryFee, setDeliveryFee] = useState("");
  const [freeAbove, setFreeAbove] = useState("");
  const [minOrder, setMinOrder] = useState("");
  const [quickEnabled, setQuickEnabled] = useState(false);
  const [quickEta, setQuickEta] = useState("");
  const [centerLat, setCenterLat] = useState("");
  const [centerLng, setCenterLng] = useState("");
  const [radius, setRadius] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const num = (v: string) => (v.trim() === "" ? undefined : Number(v));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !city.trim()) return;

    startTransition(async () => {
      try {
        await createServiceZone({
          name,
          city,
          region: region.trim() || undefined,
          pincodes: pincodes
            .split(/[\s,]+/)
            .map((p) => p.trim())
            .filter(Boolean),
          fulfilmentLocationId:
            locationId === NO_LOCATION ? undefined : locationId,
          deliveryFee: num(deliveryFee),
          freeDeliveryAbove: num(freeAbove),
          minimumOrder: num(minOrder),
          quickEnabled,
          quickEtaMinutes: quickEnabled ? num(quickEta) : undefined,
          centerLat: num(centerLat),
          centerLng: num(centerLng),
          radius: num(radius),
        });
        setOpen(false);
        setName("");
        setCity("");
        setRegion("");
        setPincodes("");
        setLocationId(NO_LOCATION);
        setDeliveryFee("");
        setFreeAbove("");
        setMinOrder("");
        setQuickEnabled(false);
        setQuickEta("");
        setCenterLat("");
        setCenterLng("");
        setRadius("");
        router.refresh();
        toast.success("Service zone created");
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Failed to create zone"
        );
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>
        <Plus data-icon="inline-start" />
        New zone
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>New service zone</DialogTitle>
          <DialogDescription>
            A centre point and radius generate coverage on save. Leave them
            blank to draw the zone on the map afterwards.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="zone-name">Name</Label>
              <Input
                id="zone-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="zone-city">City</Label>
              <Input
                id="zone-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="zone-region">Region / state (optional)</Label>
            <Input
              id="zone-region"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="zone-pincodes">Pincodes</Label>
            <Input
              id="zone-pincodes"
              value={pincodes}
              onChange={(e) => setPincodes(e.target.value)}
              placeholder="825301, 825302, 825303"
            />
            <p className="text-xs text-muted-foreground">
              Comma or space separated.
            </p>
          </div>

          <div className="space-y-2">
            <Label id="zone-location">Fulfilment location</Label>
            <Select
              items={{
                [NO_LOCATION]: "Not linked",
                ...Object.fromEntries(locations.map((l) => [l.id, l.name])),
              }}
              value={locationId}
              onValueChange={(val) => setLocationId(val ?? NO_LOCATION)}
            >
              <SelectTrigger aria-labelledby="zone-location">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_LOCATION}>Not linked</SelectItem>
                {locations.map((loc) => (
                  <SelectItem key={loc.id} value={loc.id}>
                    {loc.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label htmlFor="zone-fee">Delivery fee (₹)</Label>
              <Input
                id="zone-fee"
                inputMode="decimal"
                value={deliveryFee}
                onChange={(e) => setDeliveryFee(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="zone-free">Free above (₹)</Label>
              <Input
                id="zone-free"
                inputMode="decimal"
                value={freeAbove}
                onChange={(e) => setFreeAbove(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="zone-min">Min order (₹)</Label>
              <Input
                id="zone-min"
                inputMode="decimal"
                value={minOrder}
                onChange={(e) => setMinOrder(e.target.value)}
              />
            </div>
          </div>

          {QUICK_COMMERCE_ENABLED && (
            <label className="flex items-center gap-2.5 text-sm">
              <Checkbox
                checked={quickEnabled}
                onCheckedChange={(checked: boolean) => setQuickEnabled(checked)}
              />
              Quick delivery live in this zone
            </label>
          )}

          {QUICK_COMMERCE_ENABLED && quickEnabled && (
            <div className="space-y-2">
              <Label htmlFor="zone-eta">Quick promise (minutes)</Label>
              <Input
                id="zone-eta"
                inputMode="numeric"
                value={quickEta}
                onChange={(e) => setQuickEta(e.target.value.replace(/\D/g, ""))}
                placeholder="Blank uses the global default"
              />
            </div>
          )}

          <fieldset className="space-y-2 rounded-lg border border-border p-3">
            <legend className="px-1 text-xs font-medium text-muted-foreground">
              Coverage (optional)
            </legend>
            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="zone-lat">Centre lat</Label>
                <Input
                  id="zone-lat"
                  inputMode="decimal"
                  value={centerLat}
                  onChange={(e) => setCenterLat(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="zone-lng">Centre lng</Label>
                <Input
                  id="zone-lng"
                  inputMode="decimal"
                  value={centerLng}
                  onChange={(e) => setCenterLng(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="zone-radius">Radius (km)</Label>
                <Input
                  id="zone-radius"
                  inputMode="decimal"
                  value={radius}
                  onChange={(e) => setRadius(e.target.value)}
                />
              </div>
            </div>
          </fieldset>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending} aria-busy={pending}>
              <ButtonSpinner pending={pending} />
              {pending ? "Creating…" : "Create zone"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
