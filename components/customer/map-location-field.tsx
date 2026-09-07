"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Check, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { PickedPoint } from "@/components/customer/location-picker-map";

/**
 * Leaflet reaches for `window` at module scope, so the map cannot be
 * server-rendered — and the tile/geocoding bundle should not ship with the
 * address form either. This loader is the client boundary that defers both;
 * `ssr: false` is only permitted inside a client component.
 */
const LocationPickerMap = dynamic(
  () =>
    import("@/components/customer/location-picker-map").then(
      (m) => m.LocationPickerMap
    ),
  {
    ssr: false,
    loading: () => <Skeleton className="h-56 w-full rounded-xl" />,
  }
);

/**
 * The address form's "exact location" row: a collapsed summary of the pinned
 * point that expands into the map on demand.
 *
 * Deliberately not a nested dialog — the address form is already one, and an
 * inline panel keeps the pin, the typed address and the pincode visible
 * together, which is what makes an obviously wrong pin obvious.
 *
 * Distinct from LocationPicker, which is the header's pincode chip.
 */
export function MapLocationField({
  latitude,
  longitude,
  pincodeHint,
  onPick,
  onClear,
}: {
  latitude: number | null;
  longitude: number | null;
  pincodeHint?: string;
  onPick: (point: PickedPoint) => void;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  const pinned = latitude !== null && longitude !== null;

  return (
    <div className="rounded-lg border border-dashed p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <MapPin className="size-3.5 shrink-0 text-muted-foreground" />
            Exact map location
            {pinned && !open && (
              <Check className="size-3.5 shrink-0 text-primary" />
            )}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            {pinned
              ? `Pinned at ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`
              : "Not set — helps the rider find you and confirms we deliver here"}
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          variant={pinned || open ? "outline" : "secondary"}
          onClick={() => setOpen((prev) => !prev)}
        >
          {open ? "Done" : pinned ? "Change" : "Pin on map"}
        </Button>
      </div>

      {open && (
        <div className="mt-3">
          <LocationPickerMap
            initial={pinned ? { lat: latitude, lng: longitude } : null}
            pincodeHint={pincodeHint}
            onPick={onPick}
          />
          {pinned && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="mt-1 text-muted-foreground"
              onClick={() => {
                onClear();
                setOpen(false);
              }}
            >
              Remove pin
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export default MapLocationField;
