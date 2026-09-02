"use client";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AddressForm } from "@/components/customer/address-form";
import { MapPin, Plus } from "lucide-react";

interface AddressData {
  id: string;
  label?: string | null;
  name: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string | null;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

interface AddressSelectorProps {
  addresses: AddressData[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAddressAdded?: () => void;
}

export function AddressSelector({
  addresses,
  selectedId,
  onSelect,
  onAddressAdded,
}: AddressSelectorProps) {
  return (
    <div className="space-y-3">
      {addresses.map((addr) => (
        <button
          key={addr.id}
          type="button"
          onClick={() => onSelect(addr.id)}
          className={cn(
            "w-full rounded-lg border p-4 text-left transition-colors",
            selectedId === addr.id
              ? "border-primary bg-primary/5 ring-1 ring-primary"
              : "border-border hover:border-muted-foreground/30"
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="font-medium">{addr.name}</span>
            </div>
            <div className="flex items-center gap-1.5">
              {addr.label && (
                <Badge variant="outline" className="text-xs">
                  {addr.label}
                </Badge>
              )}
              {addr.isDefault && (
                <Badge variant="secondary" className="text-xs">
                  Default
                </Badge>
              )}
            </div>
          </div>
          <div className="mt-1.5 pl-6 text-sm text-muted-foreground">
            <p>{addr.phone}</p>
            <p>
              {addr.addressLine1}
              {addr.addressLine2 && `, ${addr.addressLine2}`}
            </p>
            <p>
              {addr.city}, {addr.state} &mdash; {addr.pincode}
            </p>
          </div>
        </button>
      ))}

      <AddressForm
        trigger={
          <Button variant="outline" className="w-full gap-2">
            <Plus className="size-4" />
            Add New Address
          </Button>
        }
        onSaved={(id) => {
          onSelect(id);
          onAddressAdded?.();
        }}
      />
    </div>
  );
}
