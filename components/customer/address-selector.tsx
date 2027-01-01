"use client";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AddressForm, type NewAddressDefaults } from "@/components/customer/address-form";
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
  defaults: NewAddressDefaults;
}

export function AddressSelector({
  addresses,
  selectedId,
  onSelect,
  onAddressAdded,
  defaults,
}: AddressSelectorProps) {
  return (
    // A radiogroup, not a stack of buttons: picking a delivery address is a
    // single choice, and screen readers were being told these were five
    // unrelated buttons with no indication of which one was active.
    <div className="space-y-3" role="radiogroup" aria-label="Delivery address">
      {addresses.map((addr) => (
        <button
          key={addr.id}
          type="button"
          role="radio"
          aria-checked={selectedId === addr.id}
          onClick={() => onSelect(addr.id)}
          className={cn(
            "w-full rounded-card border p-4 text-left transition-colors",
            selectedId === addr.id
              ? "border-primary bg-pn-green-50 ring-1 ring-primary"
              : "border-border bg-pn-ivory hover:border-pn-sage-400"
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="font-medium">{addr.name}</span>
              {selectedId === addr.id && (
                <span className="sr-only">Selected</span>
              )}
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
          <Button variant="outline" size="lg" className="w-full">
            <Plus data-icon="inline-start" />
            {addresses.length > 0 ? "Add another address" : "Add an address"}
          </Button>
        }
        defaults={defaults}
        first={addresses.length === 0}
        onSaved={(id) => {
          onSelect(id);
          onAddressAdded?.();
        }}
      />
    </div>
  );
}
