"use client";

import dynamic from "next/dynamic";
import { Check, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { PickedPoint } from "@/components/customer/location-picker-map";

/**
 * Leaflet reaches for `window` at module scope, so the map cannot be
 * server-rendered — and the tile/geocoding bundle should not ship with the
 * address form either. This loader is the client boundary that defers both.
 */
const LocationPickerMap = dynamic(
  () =>
    import("@/components/customer/location-picker-map").then(
      (m) => m.LocationPickerMap
    ),
  {
    ssr: false,
    loading: () => <Skeleton className="h-72 w-full rounded-inset sm:h-80" />,
  }
);

/**
 * The address form's "exact location" block.
 *
 * The pin is the authoritative delivery point — a rider navigates to it, and
 * `resolveCoverage` uses it — so the map leads the form rather than hiding
 * behind a "Pin on map" button. It stays open, above the text fields, with
 * the pinned address and the typed address visible together so an obviously
 * wrong pin is obvious.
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
  const pinned = latitude !== null && longitude !== null;

  return (
    <div className="rounded-lg border p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <MapPin className="size-3.5 shrink-0 text-muted-foreground" />
            Exact delivery location
            <span className="text-destructive">*</span>
            {pinned && <Check className="size-3.5 shrink-0 text-primary" />}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            {pinned
              ? `Pinned at ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`
              : "Drag the map or tap “Use my location” to set the spot the delivery person navigates to"}
          </p>
        </div>

        {pinned && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="text-muted-foreground"
            onClick={onClear}
          >
            Clear
          </Button>
        )}
      </div>

      <div className="mt-3">
        <LocationPickerMap
          initial={pinned ? { lat: latitude, lng: longitude } : null}
          pincodeHint={pincodeHint}
          onPick={onPick}
        />
      </div>
    </div>
  );
}

export default MapLocationField;
