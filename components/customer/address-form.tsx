"use client";

import { useState } from "react";
import { createAddress, updateAddress } from "@/lib/actions/users";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GooglePlacesInput } from "@/components/customer/google-places-input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Loader2 } from "lucide-react";

interface AddressData {
  id?: string;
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
  /** Filled by Places autocomplete; these columns existed but the UI never
   *  populated them, so zone matching had only the pincode to work with. */
  latitude?: number | null;
  longitude?: number | null;
  googlePlaceId?: string | null;
}

interface AddressFormProps {
  onSaved: (addressId: string) => void;
  initialData?: AddressData;
  trigger: React.ReactNode;
}

export function AddressForm({ onSaved, initialData, trigger }: AddressFormProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    label: initialData?.label ?? "",
    name: initialData?.name ?? "",
    phone: initialData?.phone ?? "",
    addressLine1: initialData?.addressLine1 ?? "",
    addressLine2: initialData?.addressLine2 ?? "",
    landmark: initialData?.landmark ?? "",
    city: initialData?.city ?? "",
    state: initialData?.state ?? "",
    pincode: initialData?.pincode ?? "",
    latitude: initialData?.latitude ?? null as number | null,
    longitude: initialData?.longitude ?? null as number | null,
    googlePlaceId: initialData?.googlePlaceId ?? "",
    isDefault: initialData?.isDefault ?? false,
  });

  function update(field: string, value: string | boolean) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);

    try {
      const payload = {
        label: form.label || undefined,
        name: form.name,
        phone: form.phone,
        addressLine1: form.addressLine1,
        addressLine2: form.addressLine2 || undefined,
        landmark: form.landmark || undefined,
        city: form.city,
        state: form.state,
        pincode: form.pincode,
        isDefault: form.isDefault,
        latitude: form.latitude ?? undefined,
        longitude: form.longitude ?? undefined,
        googlePlaceId: form.googlePlaceId || undefined,
      };

      let address;
      if (initialData?.id) {
        address = await updateAddress(initialData.id, payload);
        toast.success("Address updated");
      } else {
        address = await createAddress(payload);
        toast.success("Address added");
      }

      setOpen(false);
      onSaved(address.id);
    } catch {
      toast.error("Failed to save address");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger as React.JSX.Element} />
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>
              {initialData?.id ? "Edit Address" : "Add New Address"}
            </DialogTitle>
            <DialogDescription>
              {initialData?.id
                ? "Update your delivery address."
                : "Add a new delivery address."}
            </DialogDescription>
          </DialogHeader>

          <div className="mt-4 grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="addr-label">Label</Label>
              <Input
                id="addr-label"
                placeholder="e.g. Home, Office"
                value={form.label}
                onChange={(e) => update("label", e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="addr-name">Name *</Label>
                <Input
                  id="addr-name"
                  required
                  value={form.name}
                  onChange={(e) => update("name", e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="addr-phone">Phone *</Label>
                <Input
                  id="addr-phone"
                  required
                  value={form.phone}
                  onChange={(e) => update("phone", e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="addr-line1">Address Line 1 *</Label>
              <GooglePlacesInput
                id="addr-line1"
                value={form.addressLine1}
                onChange={(v) => update("addressLine1", v)}
                onSelect={(place) => {
                  // Fill everything we got, but never blank a field the
                  // customer already typed — Places often omits the pincode
                  // for rural addresses, and clearing it would be worse than
                  // leaving their own value alone.
                  setForm((prev) => ({
                    ...prev,
                    addressLine1: place.addressLine1 || prev.addressLine1,
                    city: place.city || prev.city,
                    state: place.state || prev.state,
                    pincode: place.pincode || prev.pincode,
                    latitude: place.latitude,
                    longitude: place.longitude,
                    googlePlaceId: place.googlePlaceId,
                  }));
                }}
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="addr-line2">Address Line 2</Label>
              <Input
                id="addr-line2"
                value={form.addressLine2}
                onChange={(e) => update("addressLine2", e.target.value)}
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="addr-landmark">Landmark</Label>
              <Input
                id="addr-landmark"
                placeholder="Near..."
                value={form.landmark}
                onChange={(e) => update("landmark", e.target.value)}
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="addr-city">City *</Label>
                <Input
                  id="addr-city"
                  required
                  value={form.city}
                  onChange={(e) => update("city", e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="addr-state">State *</Label>
                <Input
                  id="addr-state"
                  required
                  value={form.state}
                  onChange={(e) => update("state", e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="addr-pincode">Pincode *</Label>
                <Input
                  id="addr-pincode"
                  required
                  value={form.pincode}
                  onChange={(e) => update("pincode", e.target.value)}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={form.isDefault}
                onCheckedChange={(val) => update("isDefault", val === true)}
              />
              Set as default address
            </label>
          </div>

          <DialogFooter className="mt-4">
            <Button type="submit" disabled={loading}>
              {loading && <Loader2 className="size-4 animate-spin" />}
              {initialData?.id ? "Update Address" : "Add Address"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
