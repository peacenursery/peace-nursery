"use client";

import { useRouter } from "next/navigation";
import { deleteAddress } from "@/lib/actions/users";
import { toast } from "sonner";
import { AddressForm } from "@/components/customer/address-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { MapPin, Pencil, Plus, Trash2 } from "lucide-react";

interface AddressData {
  id: string;
  label?: string | null;
  name: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string | null;
  landmark?: string | null;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
  latitude?: number | null;
  longitude?: number | null;
  googlePlaceId?: string | null;
}

interface AddressManagerProps {
  addresses: AddressData[];
}

export function AddressManager({ addresses }: AddressManagerProps) {
  const router = useRouter();

  function handleSaved() {
    router.refresh();
  }

  async function handleDelete(id: string) {
    try {
      await deleteAddress(id);
      toast.success("Address deleted");
      router.refresh();
    } catch {
      toast.error("Failed to delete address");
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-semibold">Saved Addresses</h2>
        <AddressForm
          trigger={
            <Button variant="outline" size="sm" className="gap-1.5">
              <Plus className="size-3.5" />
              Add Address
            </Button>
          }
          onSaved={handleSaved}
        />
      </div>

      {addresses.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">
          No saved addresses yet.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {addresses.map((addr) => (
            <Card key={addr.id}>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <MapPin className="size-4 text-muted-foreground" />
                  {addr.label || "Address"}
                  {addr.isDefault && (
                    <Badge variant="secondary">Default</Badge>
                  )}
                  <div className="ml-auto flex gap-1">
                    <AddressForm
                      trigger={
                        <Button variant="ghost" size="icon-sm">
                          <Pencil className="size-3.5" />
                          <span className="sr-only">Edit</span>
                        </Button>
                      }
                      initialData={{
                        id: addr.id,
                        label: addr.label ?? undefined,
                        name: addr.name,
                        phone: addr.phone,
                        addressLine1: addr.addressLine1,
                        addressLine2: addr.addressLine2 ?? undefined,
                        landmark: addr.landmark ?? undefined,
                        city: addr.city,
                        state: addr.state,
                        pincode: addr.pincode,
                        isDefault: addr.isDefault,
                        latitude: addr.latitude ?? null,
                        longitude: addr.longitude ?? null,
                        googlePlaceId: addr.googlePlaceId ?? null,
                      }}
                      onSaved={handleSaved}
                    />
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => handleDelete(addr.id)}
                    >
                      <Trash2 className="size-3.5 text-destructive" />
                      <span className="sr-only">Delete</span>
                    </Button>
                  </div>
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                <p>{addr.name}</p>
                <p>
                  {addr.addressLine1}
                  {addr.addressLine2 && `, ${addr.addressLine2}`}
                </p>
                <p>
                  {addr.city}, {addr.state} &mdash; {addr.pincode}
                </p>
                {addr.phone && <p>{addr.phone}</p>}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
