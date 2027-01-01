"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { EditSheet } from "@/components/shared/edit-sheet";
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
import { createOutlet, updateOutlet, type OutletInput } from "@/lib/actions/inventory";

export type EditableOutlet = OutletInput & { id: string };

const TYPES = { OWN: "Peace Nursery (own)", PARTNER: "Partner nursery" } as const;
const STATUSES = {
  APPLIED: "Applied",
  ACTIVE: "Active",
  SUSPENDED: "Suspended",
  REJECTED: "Rejected",
} as const;

const EMPTY: OutletInput = {
  name: "",
  slug: "",
  type: "PARTNER",
  status: "APPLIED",
  addressLine1: "",
  city: "",
  state: "Jharkhand",
  pincode: "",
  prepDays: 0,
  courierEnabled: false,
  courierEtaDaysMin: 4,
  courierEtaDaysMax: 6,
  courierExcludedPrefixes: [],
};

function slugify(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Create an outlet, or edit one — details, status and courier reach. */
export function OutletFormDialog({ outlet }: { outlet?: EditableOutlet }) {
  const editing = Boolean(outlet);
  const [form, setForm] = useState<OutletInput>(EMPTY);
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [prefixes, setPrefixes] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);

  // Reset on open so a cancelled edit never leaves stale fields behind.
  const start = outlet ?? EMPTY;
  const startLat = start.latitude == null ? "" : String(start.latitude);
  const startLng = start.longitude == null ? "" : String(start.longitude);
  const startPrefixes = start.courierExcludedPrefixes.join(", ");
  function reset() {
    setForm(start);
    setLat(startLat);
    setLng(startLng);
    setPrefixes(startPrefixes);
    setSlugTouched(Boolean(outlet));
  }
  const dirty = JSON.stringify(form) !== JSON.stringify(start) || lat !== startLat || lng !== startLng || prefixes !== startPrefixes;
  // Closing a live shop is part of this form, so the button says so.
  const closing = outlet?.status === "ACTIVE" && (form.status === "SUSPENDED" || form.status === "REJECTED");

  const set = <K extends keyof OutletInput>(key: K, value: OutletInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const formId = `outlet-${outlet?.id ?? "new"}`;

  async function save() {
    const data: OutletInput = {
      ...form,
      latitude: lat.trim() === "" ? null : Number(lat),
      longitude: lng.trim() === "" ? null : Number(lng),
      courierEnabled: form.type === "OWN" && form.courierEnabled,
      courierExcludedPrefixes: prefixes.split(/[\s,]+/).map((p) => p.trim()).filter(Boolean),
    };
    if (outlet) {
      await updateOutlet(outlet.id, data);
      return "Outlet updated";
    }
    await createOutlet(data);
    return "Outlet added. Add a delivery area next.";
  }

  const text = (key: keyof OutletInput, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-2">
      <Label htmlFor={`${formId}-${key}`}>{label}</Label>
      <Input
        id={`${formId}-${key}`}
        value={(form[key] as string | null | undefined) ?? ""}
        onChange={(e) => set(key, e.target.value as never)}
        {...props}
      />
    </div>
  );

  return (
    <EditSheet
      trigger={
        <Button variant={editing ? "outline" : "default"} className="h-11 md:h-8">
          {editing ? (
            "Edit details"
          ) : (
            <>
              <Plus data-icon="inline-start" />
              Add outlet
            </>
          )}
        </Button>
      }
      title={editing ? `Edit ${outlet?.name}` : "Add outlet"}
      description="An outlet holds stock and delivers. Only Peace Nursery's own outlets can ship by courier."
      dirty={dirty}
      reset={reset}
      save={save}
      label={closing ? (form.status === "SUSPENDED" ? "Save and suspend this outlet" : "Save and reject this outlet") : editing ? "Save changes" : "Add outlet"}
      destructive={closing}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${formId}-name`}>Name</Label>
          <Input
            id={`${formId}-name`}
            value={form.name}
            onChange={(e) => {
              const name = e.target.value;
              setForm((f) => ({ ...f, name, slug: slugTouched ? f.slug : slugify(name) }));
            }}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${formId}-slug`}>Slug</Label>
          <Input
            id={`${formId}-slug`}
            value={form.slug}
            onChange={(e) => {
              setSlugTouched(true);
              set("slug", e.target.value);
            }}
            required
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label id={`${formId}-type`}>Type</Label>
          <Select
            items={TYPES}
            value={form.type}
            onValueChange={(v) => v && set("type", v as OutletInput["type"])}
          >
            <SelectTrigger aria-labelledby={`${formId}-type`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(TYPES).map(([value, label]) => (
                <SelectItem key={value} value={value}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label id={`${formId}-status`}>Status</Label>
          <Select
            items={STATUSES}
            value={form.status}
            onValueChange={(v) => v && set("status", v as OutletInput["status"])}
          >
            <SelectTrigger aria-labelledby={`${formId}-status`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(STATUSES).map(([value, label]) => (
                <SelectItem key={value} value={value}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Only active outlets appear to customers.
          </p>
        </div>
      </div>

      {closing && (
        <p role="status" className="rounded-xl bg-pn-danger-tint px-4 py-3 text-sm font-medium text-pn-danger-ink">
          {outlet?.name} stops showing to customers and gets no new orders as soon as you save.
        </p>
      )}

      {text("addressLine1", "Address", { required: true })}
      <div className="grid gap-4 sm:grid-cols-3">
        {text("city", "City", { required: true })}
        {text("state", "State", { required: true })}
        {text("pincode", "Pincode", { inputMode: "numeric", maxLength: 6, required: true })}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor={`${formId}-lat`}>Latitude</Label>
          <Input id={`${formId}-lat`} inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${formId}-lng`}>Longitude</Label>
          <Input id={`${formId}-lng`} inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${formId}-prep`}>Prep days</Label>
          <Input
            id={`${formId}-prep`}
            inputMode="numeric"
            value={String(form.prepDays)}
            onChange={(e) => set("prepDays", Number(e.target.value.replace(/\D/g, "") || 0))}
          />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {text("phone", "Phone", { inputMode: "tel" })}
        {text("email", "Email", { type: "email" })}
        {text("gstin", "GSTIN")}
      </div>
      {text("legalName", "Legal name")}
      {text("operatingHours", "Hours", { placeholder: "9:00 AM - 7:00 PM" })}

      {form.type === "OWN" && (
        <fieldset className="space-y-3 rounded-lg border border-border p-3">
          <legend className="px-1 text-xs font-medium text-muted-foreground">Courier</legend>
          <label className="flex items-center gap-2.5 text-sm">
            <Checkbox
              checked={form.courierEnabled}
              onCheckedChange={(checked: boolean) => set("courierEnabled", checked)}
            />
            Ships platform products nationwide by courier
          </label>
          {form.courierEnabled && (
            <>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor={`${formId}-cmin`}>Courier from (days)</Label>
                  <Input
                    id={`${formId}-cmin`}
                    inputMode="numeric"
                    value={String(form.courierEtaDaysMin)}
                    onChange={(e) => set("courierEtaDaysMin", Number(e.target.value.replace(/\D/g, "") || 0))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${formId}-cmax`}>to (days)</Label>
                  <Input
                    id={`${formId}-cmax`}
                    inputMode="numeric"
                    value={String(form.courierEtaDaysMax)}
                    onChange={(e) => set("courierEtaDaysMax", Number(e.target.value.replace(/\D/g, "") || 0))}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor={`${formId}-excl`}>Pincode prefixes the courier can&apos;t reach</Label>
                <Input
                  id={`${formId}-excl`}
                  value={prefixes}
                  onChange={(e) => setPrefixes(e.target.value)}
                  placeholder="744, 682555"
                />
              </div>
            </>
          )}
        </fieldset>
      )}
    </EditSheet>
  );
}
