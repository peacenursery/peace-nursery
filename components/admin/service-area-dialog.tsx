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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { ZoneMapEditorLoader } from "@/components/admin/zone-map-editor-loader";
import { createServiceArea, updateServiceArea } from "@/lib/actions/inventory";
import { errorText } from "@/lib/user-error";

export type EditableServiceArea = {
  id: string;
  name: string;
  pincodes: string[];
  etaDaysMin: number;
  etaDaysMax: number;
  centerLat: number | null;
  centerLng: number | null;
  radiusKm: number | null;
  mode: string;
  isActive: boolean;
  h3Cells: string[];
};

const str = (v: number | null | undefined) => (v == null ? "" : String(v));

/**
 * Add or edit one of an outlet's delivery areas: pincodes, delivery days,
 * radius coverage, and (when editing) the hand-drawn map.
 */
export function ServiceAreaDialog({
  outletId,
  outletCentre,
  area,
}: {
  outletId: string;
  /** The outlet's own coordinates, where the map opens for a new area. */
  outletCentre: { lat: number; lng: number };
  area?: EditableServiceArea;
}) {
  const editing = Boolean(area);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [pincodes, setPincodes] = useState("");
  const [daysMin, setDaysMin] = useState("1");
  const [daysMax, setDaysMax] = useState("2");
  const [centerLat, setCenterLat] = useState("");
  const [centerLng, setCenterLng] = useState("");
  const [radius, setRadius] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [regenerate, setRegenerate] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  // Reset on open so a cancelled edit never leaves stale fields behind.
  function reset() {
    setName(area?.name ?? "");
    setPincodes(area?.pincodes.join(", ") ?? "");
    setDaysMin(String(area?.etaDaysMin ?? 1));
    setDaysMax(String(area?.etaDaysMax ?? 2));
    setCenterLat(str(area?.centerLat ?? outletCentre.lat));
    setCenterLng(str(area?.centerLng ?? outletCentre.lng));
    setRadius(str(area?.radiusKm));
    setIsActive(area?.isActive ?? true);
    setRegenerate(false);
  }

  function onOpenChange(next: boolean) {
    if (next) reset();
    setOpen(next);
  }

  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  const formId = `area-${area?.id ?? "new"}`;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const data = {
      name,
      pincodes: pincodes.split(/[\s,]+/).map((p) => p.trim()).filter(Boolean),
      etaDaysMin: Number(daysMin),
      etaDaysMax: Number(daysMax),
      centerLat: num(centerLat),
      centerLng: num(centerLng),
      radiusKm: num(radius),
      isActive,
      regenerateCoverage: regenerate,
    };

    startTransition(async () => {
      try {
        if (area) {
          const result = await updateServiceArea(area.id, data);
          toast.success(
            result.regenerated
              ? `Area updated — coverage rebuilt (${result.cells} cells)`
              : "Area updated"
          );
        } else {
          const result = await createServiceArea(outletId, data);
          toast.success(
            result.cells > 0
              ? `Area added with ${result.cells} coverage cells`
              : "Area added — it matches its pincodes until you draw it on the map"
          );
        }
        setOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(errorText(error, "Could not save the area"));
      }
    });
  }

  const form = (
    <form id={formId} onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor={`${formId}-name`}>Name</Label>
        <Input
          id={`${formId}-name`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Hazaribagh town"
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${formId}-pins`}>Pincodes</Label>
        <Input
          id={`${formId}-pins`}
          value={pincodes}
          onChange={(e) => setPincodes(e.target.value)}
          placeholder="825301, 825302"
        />
        <p className="text-xs text-muted-foreground">
          Comma or space separated. A listed pincode is always covered, even
          before the map is drawn.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor={`${formId}-dmin`}>Delivers in, from (days)</Label>
          <Input
            id={`${formId}-dmin`}
            inputMode="numeric"
            value={daysMin}
            onChange={(e) => setDaysMin(e.target.value.replace(/\D/g, ""))}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${formId}-dmax`}>to (days)</Label>
          <Input
            id={`${formId}-dmax`}
            inputMode="numeric"
            value={daysMax}
            onChange={(e) => setDaysMax(e.target.value.replace(/\D/g, ""))}
            required
          />
        </div>
      </div>

      <fieldset className="space-y-3 rounded-lg border border-border p-3">
        <legend className="px-1 text-xs font-medium text-muted-foreground">
          Coverage by radius
        </legend>
        <div className="grid grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label htmlFor={`${formId}-lat`}>Centre lat</Label>
            <Input id={`${formId}-lat`} inputMode="decimal" value={centerLat} onChange={(e) => setCenterLat(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${formId}-lng`}>Centre lng</Label>
            <Input id={`${formId}-lng`} inputMode="decimal" value={centerLng} onChange={(e) => setCenterLng(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${formId}-rad`}>Radius (km)</Label>
            <Input id={`${formId}-rad`} inputMode="decimal" value={radius} onChange={(e) => setRadius(e.target.value)} />
          </div>
        </div>
        {editing ? (
          <label className="flex items-start gap-2.5 text-sm">
            <Checkbox
              checked={regenerate}
              onCheckedChange={(checked: boolean) => setRegenerate(checked)}
              className="mt-0.5"
            />
            <span>
              Rebuild coverage from centre + radius on save
              {area?.mode === "MANUAL" && (
                <span className="block text-xs text-muted-foreground">
                  This replaces the hand-drawn map.
                </span>
              )}
            </span>
          </label>
        ) : (
          <p className="text-xs text-muted-foreground">
            With a radius, coverage is generated on save. Leave it blank to
            draw the area on the map afterwards.
          </p>
        )}
      </fieldset>

      <label className="flex items-center gap-2.5 text-sm">
        <Checkbox checked={isActive} onCheckedChange={(checked: boolean) => setIsActive(checked)} />
        Delivering to this area
      </label>
    </form>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        render={<Button variant={editing ? "outline" : "default"} size="sm" />}
      >
        {editing ? (
          "Edit"
        ) : (
          <>
            <Plus data-icon="inline-start" />
            Add area
          </>
        )}
      </DialogTrigger>
      <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="shrink-0 border-b px-6 py-4">
          <DialogTitle>{editing ? "Edit delivery area" : "Add delivery area"}</DialogTitle>
          <DialogDescription>
            {area
              ? `${area.name} · ${area.mode === "MANUAL" ? "hand-drawn" : area.mode === "RADIUS" ? "radius" : "pincodes only"} · ${area.h3Cells.length} cells`
              : "Where this outlet delivers with its own delivery people."}
          </DialogDescription>
        </DialogHeader>

        {area ? (
          <Tabs defaultValue="config" className="flex min-h-0 flex-1 flex-col">
            <div className="shrink-0 border-b px-6 pt-2">
              <TabsList>
                <TabsTrigger value="config">Details</TabsTrigger>
                <TabsTrigger value="map">Map coverage</TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="config" className="mt-0 min-h-0 flex-1 overflow-y-auto px-6 py-4">
              {form}
            </TabsContent>
            <TabsContent value="map" className="mt-0 min-h-0 flex-1 overflow-y-auto px-6 py-4">
              {open && (
                <ZoneMapEditorLoader
                  zoneId={area.id}
                  zoneName={area.name}
                  initialCells={area.h3Cells}
                  centre={{
                    lat: area.centerLat ?? outletCentre.lat,
                    lng: area.centerLng ?? outletCentre.lng,
                  }}
                />
              )}
            </TabsContent>
          </Tabs>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">{form}</div>
        )}

        <div className="flex shrink-0 justify-end gap-2 border-t px-6 py-4">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={pending} aria-busy={pending}>
            <ButtonSpinner pending={pending} />
            {pending ? "Saving…" : editing ? "Save changes" : "Add area"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
