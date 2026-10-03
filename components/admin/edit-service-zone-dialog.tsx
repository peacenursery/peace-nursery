"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { ZoneMapEditorLoader } from "@/components/admin/zone-map-editor-loader";
import { updateServiceZone } from "@/lib/actions/inventory";
import { QUICK_COMMERCE_ENABLED } from "@/lib/constants";

const NO_LOCATION = "__none__";
const DEFAULT_CENTRE = { lat: 23.9925, lng: 85.3637 };

export type EditableServiceZone = {
  id: string;
  name: string;
  city: string;
  region: string | null;
  pincodes: string[];
  fulfilmentLocationId: string | null;
  deliveryFee: { toString(): string } | number | null;
  freeDeliveryAbove: { toString(): string } | number | null;
  minimumOrder: { toString(): string } | number | null;
  quickEnabled: boolean;
  quickEtaMinutes: number | null;
  standardEtaDaysMin: number;
  standardEtaDaysMax: number;
  centerLat: number | null;
  centerLng: number | null;
  radius: number | null;
  coverageMode: string;
  h3Cells: string[];
  fulfilmentLocation: {
    name: string;
    latitude?: number | null;
    longitude?: number | null;
  } | null;
};

function moneyStr(v: EditableServiceZone["deliveryFee"]): string {
  if (v == null) return "";
  return String(Number(v));
}

/**
 * Single Edit entry for a service zone — config, delivery promise, radius
 * regenerate, and map coverage in one dialog.
 */
export function EditServiceZoneDialog({
  zone,
  locations,
}: {
  zone: EditableServiceZone;
  locations: { id: string; name: string; latitude?: number | null; longitude?: number | null }[];
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(zone.name);
  const [city, setCity] = useState(zone.city);
  const [region, setRegion] = useState(zone.region ?? "");
  const [pincodes, setPincodes] = useState(zone.pincodes.join(", "));
  const [locationId, setLocationId] = useState(
    zone.fulfilmentLocationId ?? NO_LOCATION
  );
  const [deliveryFee, setDeliveryFee] = useState(moneyStr(zone.deliveryFee));
  const [freeAbove, setFreeAbove] = useState(moneyStr(zone.freeDeliveryAbove));
  const [minOrder, setMinOrder] = useState(moneyStr(zone.minimumOrder));
  const [quickEnabled, setQuickEnabled] = useState(zone.quickEnabled);
  const [quickEta, setQuickEta] = useState(
    zone.quickEtaMinutes?.toString() ?? ""
  );
  const [daysMin, setDaysMin] = useState(String(zone.standardEtaDaysMin));
  const [daysMax, setDaysMax] = useState(String(zone.standardEtaDaysMax));
  const [centerLat, setCenterLat] = useState(
    zone.centerLat != null ? String(zone.centerLat) : ""
  );
  const [centerLng, setCenterLng] = useState(
    zone.centerLng != null ? String(zone.centerLng) : ""
  );
  const [radius, setRadius] = useState(
    zone.radius != null ? String(zone.radius) : ""
  );
  const [regenerateCoverage, setRegenerateCoverage] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  // Reset form when opening so a cancelled edit does not leave stale fields.
  useEffect(() => {
    if (!open) return;
    setName(zone.name);
    setCity(zone.city);
    setRegion(zone.region ?? "");
    setPincodes(zone.pincodes.join(", "));
    setLocationId(zone.fulfilmentLocationId ?? NO_LOCATION);
    setDeliveryFee(moneyStr(zone.deliveryFee));
    setFreeAbove(moneyStr(zone.freeDeliveryAbove));
    setMinOrder(moneyStr(zone.minimumOrder));
    setQuickEnabled(zone.quickEnabled);
    setQuickEta(zone.quickEtaMinutes?.toString() ?? "");
    setDaysMin(String(zone.standardEtaDaysMin));
    setDaysMax(String(zone.standardEtaDaysMax));
    setCenterLat(zone.centerLat != null ? String(zone.centerLat) : "");
    setCenterLng(zone.centerLng != null ? String(zone.centerLng) : "");
    setRadius(zone.radius != null ? String(zone.radius) : "");
    setRegenerateCoverage(false);
  }, [open, zone]);

  const num = (v: string) => (v.trim() === "" ? null : Number(v));

  const linked = locations.find((l) => l.id === locationId);
  const mapCentre = {
    lat:
      zone.centerLat ??
      linked?.latitude ??
      zone.fulfilmentLocation?.latitude ??
      DEFAULT_CENTRE.lat,
    lng:
      zone.centerLng ??
      linked?.longitude ??
      zone.fulfilmentLocation?.longitude ??
      DEFAULT_CENTRE.lng,
  };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !city.trim()) return;

    startTransition(async () => {
      try {
        const result = await updateServiceZone(zone.id, {
          name,
          city,
          region: region.trim() || null,
          pincodes: pincodes
            .split(/[\s,]+/)
            .map((p) => p.trim())
            .filter(Boolean),
          fulfilmentLocationId:
            locationId === NO_LOCATION ? null : locationId,
          deliveryFee: num(deliveryFee),
          freeDeliveryAbove: num(freeAbove),
          minimumOrder: num(minOrder),
          quickEnabled,
          quickEtaMinutes: quickEnabled ? num(quickEta) : null,
          standardEtaDaysMin: Number(daysMin),
          standardEtaDaysMax: Number(daysMax),
          centerLat: num(centerLat),
          centerLng: num(centerLng),
          radius: num(radius),
          regenerateCoverage,
        });
        setOpen(false);
        router.refresh();
        toast.success(
          result.regenerated
            ? `Zone updated — coverage rebuilt (${result.cells} cells)`
            : "Zone updated"
        );
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Failed to update zone"
        );
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        Edit
      </DialogTrigger>
      <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="shrink-0 border-b px-6 py-4">
          <DialogTitle>Edit service zone</DialogTitle>
          <DialogDescription>
            {zone.name}
            {zone.coverageMode === "MANUAL"
              ? " · Hand-drawn coverage"
              : " · Radius-generated coverage"}
            {zone.h3Cells.length > 0
              ? ` · ${zone.h3Cells.length} cells`
              : " · No coverage yet"}
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="config" className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b px-6 pt-2">
            <TabsList>
              <TabsTrigger value="config">Config</TabsTrigger>
              <TabsTrigger value="map">Map coverage</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent
            value="config"
            className="mt-0 min-h-0 flex-1 overflow-y-auto px-6 py-4"
          >
            <form id={`edit-zone-${zone.id}`} onSubmit={submit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor={`edit-name-${zone.id}`}>Name</Label>
                  <Input
                    id={`edit-name-${zone.id}`}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`edit-city-${zone.id}`}>City</Label>
                  <Input
                    id={`edit-city-${zone.id}`}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor={`edit-region-${zone.id}`}>Region / state</Label>
                <Input
                  id={`edit-region-${zone.id}`}
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor={`edit-pins-${zone.id}`}>Pincodes</Label>
                <Input
                  id={`edit-pins-${zone.id}`}
                  value={pincodes}
                  onChange={(e) => setPincodes(e.target.value)}
                  placeholder="825301, 825302, 825303"
                />
                <p className="text-xs text-muted-foreground">
                  Comma or space separated. Exact pins win before H3 matching.
                </p>
              </div>

              <div className="space-y-2">
                <Label id={`edit-loc-${zone.id}`}>Fulfilment location</Label>
                <Select
                  items={{
                    [NO_LOCATION]: "Not linked",
                    ...Object.fromEntries(locations.map((l) => [l.id, l.name])),
                  }}
                  value={locationId}
                  onValueChange={(val) => setLocationId(val ?? NO_LOCATION)}
                >
                  <SelectTrigger aria-labelledby={`edit-loc-${zone.id}`}>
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
                  <Label htmlFor={`edit-fee-${zone.id}`}>Delivery fee (₹)</Label>
                  <Input
                    id={`edit-fee-${zone.id}`}
                    inputMode="decimal"
                    value={deliveryFee}
                    onChange={(e) => setDeliveryFee(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`edit-free-${zone.id}`}>Free above (₹)</Label>
                  <Input
                    id={`edit-free-${zone.id}`}
                    inputMode="decimal"
                    value={freeAbove}
                    onChange={(e) => setFreeAbove(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`edit-min-${zone.id}`}>Min order (₹)</Label>
                  <Input
                    id={`edit-min-${zone.id}`}
                    inputMode="decimal"
                    value={minOrder}
                    onChange={(e) => setMinOrder(e.target.value)}
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Checkout fee still follows Delivery rules scoped to this zone.
                These fields are the zone defaults shown in admin.
              </p>

              <fieldset className="space-y-3 rounded-lg border border-border p-3">
                <legend className="px-1 text-xs font-medium text-muted-foreground">
                  Delivery promise
                </legend>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor={`edit-dmin-${zone.id}`}>
                      Standard from (days)
                    </Label>
                    <Input
                      id={`edit-dmin-${zone.id}`}
                      inputMode="numeric"
                      value={daysMin}
                      onChange={(e) =>
                        setDaysMin(e.target.value.replace(/\D/g, ""))
                      }
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`edit-dmax-${zone.id}`}>
                      Standard to (days)
                    </Label>
                    <Input
                      id={`edit-dmax-${zone.id}`}
                      inputMode="numeric"
                      value={daysMax}
                      onChange={(e) =>
                        setDaysMax(e.target.value.replace(/\D/g, ""))
                      }
                      required
                    />
                  </div>
                </div>

                {QUICK_COMMERCE_ENABLED && (
                  <>
                    <label className="flex items-center gap-2.5 text-sm">
                      <Checkbox
                        checked={quickEnabled}
                        onCheckedChange={(checked: boolean) =>
                          setQuickEnabled(checked)
                        }
                      />
                      Quick delivery live in this zone
                    </label>
                    {quickEnabled && (
                      <div className="space-y-2">
                        <Label htmlFor={`edit-qeta-${zone.id}`}>
                          Quick promise (minutes)
                        </Label>
                        <Input
                          id={`edit-qeta-${zone.id}`}
                          inputMode="numeric"
                          value={quickEta}
                          onChange={(e) =>
                            setQuickEta(e.target.value.replace(/\D/g, ""))
                          }
                          placeholder="Blank uses the global default"
                        />
                      </div>
                    )}
                  </>
                )}
              </fieldset>

              <fieldset className="space-y-3 rounded-lg border border-border p-3">
                <legend className="px-1 text-xs font-medium text-muted-foreground">
                  Coverage (radius)
                </legend>
                <div className="grid grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor={`edit-lat-${zone.id}`}>Centre lat</Label>
                    <Input
                      id={`edit-lat-${zone.id}`}
                      inputMode="decimal"
                      value={centerLat}
                      onChange={(e) => setCenterLat(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`edit-lng-${zone.id}`}>Centre lng</Label>
                    <Input
                      id={`edit-lng-${zone.id}`}
                      inputMode="decimal"
                      value={centerLng}
                      onChange={(e) => setCenterLng(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`edit-rad-${zone.id}`}>Radius (km)</Label>
                    <Input
                      id={`edit-rad-${zone.id}`}
                      inputMode="decimal"
                      value={radius}
                      onChange={(e) => setRadius(e.target.value)}
                    />
                  </div>
                </div>
                <label className="flex items-start gap-2.5 text-sm">
                  <Checkbox
                    checked={regenerateCoverage}
                    onCheckedChange={(checked: boolean) =>
                      setRegenerateCoverage(checked)
                    }
                    className="mt-0.5"
                  />
                  <span>
                    Regenerate H3 coverage from centre + radius on save
                    {zone.coverageMode === "MANUAL" && (
                      <span className="block text-xs text-muted-foreground">
                        This replaces the current hand-drawn map.
                      </span>
                    )}
                  </span>
                </label>
              </fieldset>
            </form>
          </TabsContent>

          <TabsContent
            value="map"
            className="mt-0 min-h-0 flex-1 overflow-y-auto px-6 py-4"
          >
            {open && (
              <ZoneMapEditorLoader
                zoneId={zone.id}
                zoneName={zone.name}
                initialCells={zone.h3Cells}
                centre={mapCentre}
              />
            )}
          </TabsContent>
        </Tabs>

        <div className="flex shrink-0 justify-end gap-2 border-t px-6 py-4">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={`edit-zone-${zone.id}`}
            disabled={pending}
            aria-busy={pending}
          >
            <ButtonSpinner pending={pending} />
            {pending ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
