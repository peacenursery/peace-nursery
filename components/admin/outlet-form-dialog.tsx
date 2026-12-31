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
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { createOutlet, updateOutlet, type OutletInput } from "@/lib/actions/inventory";
import { errorText } from "@/lib/user-error";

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
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<OutletInput>(EMPTY);
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [prefixes, setPrefixes] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  // Reset on open so a cancelled edit never leaves stale fields behind.
  function onOpenChange(next: boolean) {
    if (next) {
      const start = outlet ?? EMPTY;
      setForm(start);
      setLat(start.latitude == null ? "" : String(start.latitude));
      setLng(start.longitude == null ? "" : String(start.longitude));
      setPrefixes(start.courierExcludedPrefixes.join(", "));
      setSlugTouched(Boolean(outlet));
    }
    setOpen(next);
  }

  const set = <K extends keyof OutletInput>(key: K, value: OutletInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const formId = `outlet-${outlet?.id ?? "new"}`;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const data: OutletInput = {
      ...form,
      latitude: lat.trim() === "" ? null : Number(lat),
      longitude: lng.trim() === "" ? null : Number(lng),
      courierEnabled: form.type === "OWN" && form.courierEnabled,
      courierExcludedPrefixes: prefixes.split(/[\s,]+/).map((p) => p.trim()).filter(Boolean),
    };
    startTransition(async () => {
      try {
        if (outlet) {
          await updateOutlet(outlet.id, data);
          toast.success("Outlet updated");
        } else {
          await createOutlet(data);
          toast.success("Outlet added — add a delivery area next");
        }
        setOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(errorText(error, "Could not save the outlet"));
      }
    });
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button variant={editing ? "outline" : "default"} size="sm" />}>
        {editing ? (
          "Edit details"
        ) : (
          <>
            <Plus data-icon="inline-start" />
            Add outlet
          </>
        )}
      </DialogTrigger>
      <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="shrink-0 border-b px-6 py-4">
          <DialogTitle>{editing ? `Edit ${outlet?.name}` : "Add outlet"}</DialogTitle>
          <DialogDescription>
            An outlet holds stock and delivers. Only Peace Nursery&apos;s own
            outlets can ship by courier.
          </DialogDescription>
        </DialogHeader>

        <form id={formId} onSubmit={submit} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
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
                <SelectTrigger aria-labelledby={`${formId}-type`}>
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
                <SelectTrigger aria-labelledby={`${formId}-status`}>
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
          <div className="grid gap-4 sm:grid-cols-3">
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
        </form>

        <div className="flex shrink-0 justify-end gap-2 border-t px-6 py-4">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={pending} aria-busy={pending}>
            <ButtonSpinner pending={pending} />
            {pending ? "Saving…" : editing ? "Save changes" : "Add outlet"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
