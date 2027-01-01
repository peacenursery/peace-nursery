"use client";

import { useState } from "react";
import { MapPin } from "lucide-react";
import { toast } from "sonner";
import { createAddress, updateAddress } from "@/lib/actions/users";
import { AddressMap } from "@/components/customer/address-map";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ButtonSpinner } from "@/components/ui/loaders";
import type { AddressParts } from "@/lib/google-maps";
import { errorText } from "@/lib/user-error";
import { cn } from "@/lib/utils";

interface AddressData {
  id: string;
  label?: string;
  name: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string;
  landmark?: string;
  city: string;
  state: string;
  pincode: string;
  isDefault?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  googlePlaceId?: string | null;
}

/** What a new address starts with: the customer's own details, and where the map opens. */
export type NewAddressDefaults = { name: string; phone: string; lat?: number; lng?: number };

interface AddressFormProps {
  onSaved: (addressId: string) => void;
  initialData?: AddressData;
  defaults?: NewAddressDefaults;
  /** Their first address starts as the one used first. */
  first?: boolean;
  trigger: React.ReactNode;
}

const HAZARIBAGH = { lat: 23.9925, lng: 85.3637 };

export function AddressForm({ trigger, ...props }: AddressFormProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger as React.JSX.Element} />
      <DialogContent className="flex h-[min(52rem,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg md:h-[min(44rem,calc(100dvh-2rem))] md:max-w-4xl">
        {/* Mounted with the dialog, so it always opens fresh. */}
        <AddressFields {...props} close={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

/**
 * Pin first, then the few things Google can't know. On a phone these are two
 * steps; from md up they sit side by side.
 *
 * The house number is addressLine1 and the area is addressLine2, so what the
 * pin fills in never touches what the customer typed.
 */
function AddressFields({
  onSaved,
  initialData,
  defaults,
  first,
  close,
}: Omit<AddressFormProps, "trigger"> & { close: () => void }) {
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<"map" | "details">("map");
  const [mapFailed, setMapFailed] = useState(false);
  const [looking, setLooking] = useState(false);
  const [editPlace, setEditPlace] = useState(false);
  const [pin, setPin] = useState(
    initialData?.latitude != null && initialData.longitude != null ? { lat: initialData.latitude, lng: initialData.longitude } : null
  );
  const [start] = useState(pin ?? (defaults?.lat && defaults.lng ? { lat: defaults.lat, lng: defaults.lng } : HAZARIBAGH));
  const [placeId, setPlaceId] = useState(initialData?.googlePlaceId ?? "");
  const [form, setForm] = useState({
    label: initialData ? (initialData.label ?? "") : "Home",
    name: initialData?.name ?? defaults?.name ?? "",
    phone: initialData?.phone ?? defaults?.phone ?? "",
    addressLine1: initialData?.addressLine1 ?? "",
    addressLine2: initialData?.addressLine2 ?? "",
    landmark: initialData?.landmark ?? "",
    city: initialData?.city ?? "",
    state: initialData?.state ?? "",
    pincode: initialData?.pincode ?? "",
    isDefault: initialData?.isDefault ?? first ?? false,
  });
  // Typed by the customer, so the pin leaves it alone. An older address may
  // hold a flat number in line 2, which counts as typed.
  const [typed, setTyped] = useState<string[]>(initialData?.addressLine2 ? ["addressLine2"] : []);

  const field = (name: "label" | "name" | "phone" | "addressLine1" | "addressLine2" | "landmark" | "city" | "state" | "pincode") => ({
    id: `addr-${name}`,
    value: form[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      setTyped((prev) => [...prev, name]);
      setForm((prev) => ({ ...prev, [name]: e.target.value }));
    },
  });

  function handlePick(point: { lat: number; lng: number }, parts?: AddressParts | null, pickedId = "") {
    setPin(point);
    setPlaceId(pickedId);
    setLooking(parts === undefined);
    if (parts === undefined) return;
    const fill = (name: string, now: string, next = "") => (typed.includes(name) ? now : next || now);
    setForm((prev) => ({
      ...prev,
      // The old area is wrong for a new pin, so this one empties when Google has none.
      addressLine2: typed.includes("addressLine2") || !parts ? prev.addressLine2 : parts.area,
      city: fill("city", prev.city, parts?.city),
      state: fill("state", prev.state, parts?.state),
      pincode: fill("pincode", prev.pincode, parts?.pincode),
    }));
    if (!parts?.city || !parts.state || !parts.pincode) setEditPlace(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pin && !mapFailed) {
      setStep("map");
      toast.error("Put the pin on your gate first");
      return;
    }
    if (!form.city || !form.state || !form.pincode) {
      setEditPlace(true);
      toast.error("Add your city, state and pincode");
      return;
    }
    setLoading(true);
    try {
      // null, not undefined: undefined would leave an old pin on the row.
      const payload = { ...form, latitude: pin?.lat ?? null, longitude: pin?.lng ?? null, googlePlaceId: placeId || null };
      const address = initialData ? await updateAddress(initialData.id, payload) : await createAddress(payload);
      toast.success(initialData ? "Address updated" : "Address added");
      close();
      onSaved(address.id);
    } catch (error) {
      toast.error(errorText(error, "Could not save the address. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  const onDetails = step === "details" || mapFailed;
  const placeOpen = editPlace || mapFailed;
  const ownLabel = initialData?.label && !["Home", "Work"].includes(initialData.label) ? initialData.label : "Other";

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
      <DialogHeader className="shrink-0 px-4 pt-5 pr-12 pb-4 md:px-7 md:pt-6">
        <DialogTitle className="text-xl md:text-2xl">{initialData ? "Edit address" : "Add a delivery address"}</DialogTitle>
        <DialogDescription>
          {mapFailed ? "Type your full address. A landmark helps the delivery person find you." : "Put the pin on your gate. The delivery person follows it."}
        </DialogDescription>
      </DialogHeader>

      <div className="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-2 md:gap-7 md:px-7 md:pb-5">
        <div className={cn("min-h-0 flex-1 flex-col gap-3.5 px-4 pb-3 md:flex md:p-0", onDetails ? "hidden" : "flex")}>
          <AddressMap start={start} pin={pin} onPick={handlePick} onFail={() => setMapFailed(true)} />
        </div>

        <div className={cn("min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-1 pb-4 md:flex md:px-1 md:py-0", onDetails ? "flex" : "hidden")}>
          <div className="rounded-inset bg-muted p-3.5">
            {!mapFailed && (
              <div className="flex items-start gap-2.5">
                <PlaceLine pinned={!!pin} looking={looking} form={form} />
                <Button type="button" variant="link" className="px-1 md:hidden" onClick={() => setStep("map")}>
                  Move pin
                </Button>
              </div>
            )}
            {pin && !placeOpen && !looking && (
              <Button type="button" variant="link" className="ml-6 px-0" onClick={() => setEditPlace(true)}>
                Wrong area or pincode?
              </Button>
            )}
            {placeOpen && (
              <div className={cn("grid grid-cols-2 gap-3", !mapFailed && "mt-3")}>
                <div className="col-span-2 grid gap-1.5">
                  <Label htmlFor="addr-addressLine2">Area, street</Label>
                  <Input {...field("addressLine2")} maxLength={200} autoComplete="address-line2" className="bg-card" />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="addr-city">City</Label>
                  <Input {...field("city")} required maxLength={100} autoComplete="address-level2" className="bg-card" />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="addr-state">State</Label>
                  <Input {...field("state")} required maxLength={100} autoComplete="address-level1" className="bg-card" />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="addr-pincode">Pincode</Label>
                  <Input
                    {...field("pincode")}
                    required
                    inputMode="numeric"
                    pattern="[1-9][0-9]{5}"
                    title="6 digits"
                    maxLength={6}
                    autoComplete="postal-code"
                    className="bg-card"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="addr-addressLine1">House or flat no., building</Label>
            <Input {...field("addressLine1")} required maxLength={200} placeholder="Flat 2B, Green View" autoComplete="address-line1" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="addr-landmark">Landmark (optional)</Label>
            <Input {...field("landmark")} maxLength={200} placeholder="Opposite the water tank" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="addr-name">Name</Label>
              <Input {...field("name")} required maxLength={120} autoComplete="name" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="addr-phone">Phone</Label>
              <Input {...field("phone")} required type="tel" maxLength={20} autoComplete="tel" />
            </div>
          </div>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Save as</legend>
            <div className="grid grid-cols-3 gap-2">
              {["Home", "Work", ownLabel].map((label) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={form.label === label}
                  onClick={() => setForm((prev) => ({ ...prev, label }))}
                  className={cn(
                    "min-h-11 truncate rounded-lg border px-2 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    form.label === label ? "border-primary bg-pn-green-50 text-primary ring-1 ring-primary" : "border-input"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="flex min-h-11 items-center gap-2.5 text-sm">
            <Checkbox checked={form.isDefault} onCheckedChange={(val) => setForm((prev) => ({ ...prev, isDefault: val === true }))} />
            Use this address first next time
          </label>
        </div>
      </div>

      <div className="shrink-0 border-t px-4 py-3 md:grid md:grid-cols-2 md:gap-7 md:px-7">
        {!onDetails && (
          <div className="space-y-3 md:hidden">
            <div className="flex items-start gap-2.5">
              <PlaceLine pinned={!!pin} looking={looking} form={form} />
            </div>
            <Button type="button" size="lg" className="w-full" disabled={!pin} onClick={() => setStep("details")}>
              Deliver here
            </Button>
          </div>
        )}
        <Button type="submit" size="lg" disabled={loading} aria-busy={loading} className={cn("w-full md:col-start-2 md:inline-flex", !onDetails && "hidden")}>
          <ButtonSpinner pending={loading} />
          {initialData ? "Save changes" : "Save address"}
        </Button>
      </div>
    </form>
  );
}

/** The place under the pin, in words. */
function PlaceLine({
  pinned,
  looking,
  form,
}: {
  pinned: boolean;
  looking: boolean;
  form: { addressLine2: string; city: string; state: string; pincode: string };
}) {
  const rest = [form.city, form.state].filter(Boolean).join(", ");
  return (
    <>
      <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
      <p className="min-w-0 flex-1 text-sm text-muted-foreground" aria-live="polite">
        {looking ? (
          "Finding this place…"
        ) : !pinned ? (
          "Search, drag the map or use your location to place the pin."
        ) : (
          <>
            <span className="line-clamp-2 text-base font-semibold text-foreground">{form.addressLine2 || form.city || "Pin placed"}</span>
            {[rest, form.pincode].filter(Boolean).join(" ") || "Add the city and pincode next."}
          </>
        )}
      </p>
    </>
  );
}
