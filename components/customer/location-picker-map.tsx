"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MapContainer, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
import { Crosshair, MapPin } from "lucide-react";
import { ButtonSpinner } from "@/components/ui/loaders";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import "leaflet/dist/leaflet.css";

export type PickedPoint = {
  latitude: number;
  longitude: number;
  /** Present only when reverse geocoding succeeded. */
  addressLine1?: string;
  city?: string;
  state?: string;
  pincode?: string;
};

/** Geographic centre of India — the "we have no idea where you are" view. */
const INDIA_CENTRE = { lat: 22.9734, lng: 78.6569 };
const INDIA_ZOOM = 4;

/** Close enough to pick a gate, not a neighbourhood. */
const PIN_ZOOM = 17;

type Target = { lat: number; lng: number; zoom: number };

/**
 * Leaflet measures its container once, at mount. Inside a dialog the container
 * is still animating then, so the tiles lay out against the wrong size and the
 * map renders as a grey band until something forces a re-measure.
 */
function SizeFix() {
  const map = useMap();
  useEffect(() => {
    const timer = setTimeout(() => map.invalidateSize(), 200);
    return () => clearTimeout(timer);
  }, [map]);
  return null;
}

/** Imperative recentre. A new `target` object means "move now". */
function Recentre({ target }: { target: Target | null }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.setView([target.lat, target.lng], target.zoom);
  }, [target, map]);
  return null;
}

function CentreWatcher({ onMove }: { onMove: (lat: number, lng: number) => void }) {
  const map = useMapEvents({
    moveend: () => {
      const c = map.getCenter();
      onMove(c.lat, c.lng);
    },
  });
  return null;
}

type GoogleComponent = { long_name: string; types: string[] };

function part(components: GoogleComponent[], type: string): string {
  return components.find((c) => c.types.includes(type))?.long_name ?? "";
}

/**
 * Drop a pin on the exact delivery point.
 *
 * The pin is a fixed overlay at the centre of the viewport rather than a
 * Leaflet marker: the customer drags the map under it, which is the pattern
 * every Indian delivery app has trained them on, and it sidesteps Leaflet's
 * broken default marker-icon URLs under a bundler.
 *
 * Tiles come from OpenStreetMap, so the map works with no API key at all.
 * Reverse geocoding is the only part that needs Google, and its absence
 * costs the customer nothing but the auto-filled fields.
 */
export function LocationPickerMap({
  initial,
  /** Used to centre the map when no point has been picked yet. */
  pincodeHint,
  onPick,
}: {
  initial: { lat: number; lng: number } | null;
  pincodeHint?: string;
  onPick: (point: PickedPoint) => void;
}) {
  const [target, setTarget] = useState<Target | null>(null);
  const [centre, setCentre] = useState(initial ?? INDIA_CENTRE);
  const [locating, setLocating] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [label, setLabel] = useState<string | null>(null);

  const geocoderRef = useRef<google.maps.Geocoder | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestRef = useRef<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!key) return;

    let cancelled = false;
    setOptions({ key, v: "weekly" });
    importLibrary("geocoding")
      .then(() => {
        if (!cancelled) geocoderRef.current = new google.maps.Geocoder();
      })
      .catch((error: unknown) => {
        console.warn("[map-picker] geocoding library failed to load", error);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const reverseGeocode = useCallback(
    async (lat: number, lng: number) => {
      const geocoder = geocoderRef.current;
      if (!geocoder) {
        onPick({ latitude: lat, longitude: lng });
        return;
      }

      setResolving(true);
      try {
        // An invalid/blocked key makes geocode() resolve to `undefined`
        // rather than reject, so this is read defensively.
        const response = await geocoder.geocode({ location: { lat, lng } });
        const top = response?.results?.[0];
        if (!top) {
          setLabel(null);
          onPick({ latitude: lat, longitude: lng });
          return;
        }

        const parts = (top.address_components ?? []) as GoogleComponent[];
        const line = [
          part(parts, "street_number"),
          part(parts, "route"),
          part(parts, "sublocality_level_1"),
        ]
          .filter(Boolean)
          .join(", ");

        setLabel(top.formatted_address ?? null);
        onPick({
          latitude: lat,
          longitude: lng,
          addressLine1: line || top.formatted_address || undefined,
          city:
            part(parts, "locality") ||
            part(parts, "administrative_area_level_3") ||
            undefined,
          state: part(parts, "administrative_area_level_1") || undefined,
          pincode: part(parts, "postal_code") || undefined,
        });
      } catch (error) {
        // A failed lookup must not cost the customer their pin.
        console.warn("[map-picker] reverse geocode failed", error);
        setLabel(null);
        onPick({ latitude: lat, longitude: lng });
      } finally {
        setResolving(false);
      }
    },
    [onPick]
  );

  const handleMove = useCallback(
    (lat: number, lng: number) => {
      setCentre({ lat, lng });
      latestRef.current = { lat, lng };

      // Dragging fires moveend once per gesture, but a flick can chain a few,
      // and zooming fires it too. Debouncing keeps one billable geocode per
      // resting position.
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        const point = latestRef.current;
        if (point) void reverseGeocode(point.lat, point.lng);
      }, 500);
    },
    [reverseGeocode]
  );

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  // No saved point, but they have typed a pincode — start the map there
  // instead of at the whole subcontinent.
  useEffect(() => {
    if (initial || !pincodeHint || !/^[1-9][0-9]{5}$/.test(pincodeHint)) return;

    let cancelled = false;

    const attempt = () => {
      const geocoder = geocoderRef.current;
      if (!geocoder) return false;
      geocoder
        .geocode({
          componentRestrictions: { postalCode: pincodeHint, country: "IN" },
        })
        .then((response) => {
          const loc = response?.results?.[0]?.geometry?.location;
          if (cancelled || !loc) return;
          setTarget({ lat: loc.lat(), lng: loc.lng(), zoom: 14 });
        })
        .catch(() => {
          /* fall back to the India view */
        });
      return true;
    };

    // The geocoding library may not have finished importing on first paint.
    if (!attempt()) {
      const retry = setTimeout(attempt, 1200);
      return () => {
        cancelled = true;
        clearTimeout(retry);
      };
    }

    return () => {
      cancelled = true;
    };
  }, [initial, pincodeHint]);

  function useMyLocation() {
    if (!navigator.geolocation) {
      toast.error("This browser cannot share your location");
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const { latitude, longitude } = position.coords;
        // setView fires its own moveend, which the watcher picks up — but the
        // pin should follow immediately even if the map animation is skipped.
        setTarget({ lat: latitude, lng: longitude, zoom: PIN_ZOOM });
        handleMove(latitude, longitude);
      },
      (error) => {
        setLocating(false);
        toast.error(
          error.code === error.PERMISSION_DENIED
            ? "Location permission denied — drag the map to your address instead"
            : "Could not get your location — drag the map instead"
        );
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 }
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative isolate z-0 h-72 overflow-hidden rounded-inset border sm:h-80">
        <MapContainer
          center={[
            initial?.lat ?? INDIA_CENTRE.lat,
            initial?.lng ?? INDIA_CENTRE.lng,
          ]}
          zoom={initial ? PIN_ZOOM : INDIA_ZOOM}
          className="h-full w-full"
          // The map sits inside a scrollable dialog: wheel-zoom would swallow
          // the scroll gesture over a third of the form. Pinch and the +/-
          // control still zoom.
          scrollWheelZoom={false}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <SizeFix />
          <Recentre target={target} />
          <CentreWatcher onMove={handleMove} />
        </MapContainer>

        {/* Above the tiles, but must not eat the drag gesture. */}
        <div className="pointer-events-none absolute inset-0 z-[1000] flex items-center justify-center">
          <MapPin
            className="size-8 -translate-y-3 fill-primary/20 text-primary drop-shadow"
            strokeWidth={2}
          />
        </div>

        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="absolute right-2 bottom-2 z-[1000] shadow"
          onClick={useMyLocation}
          disabled={locating}
          aria-busy={locating}
        >
          <ButtonSpinner pending={locating}>
            <Crosshair className="size-3.5" data-icon="inline-start" />
          </ButtonSpinner>
          Use my location
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">
        {resolving
          ? "Finding this place…"
          : (label ??
            "Drag the map so the pin sits on your gate — this is the point the delivery person navigates to.")}
      </p>
      <p className="text-xs text-muted-foreground tabular-nums">
        {centre.lat.toFixed(5)}, {centre.lng.toFixed(5)}
      </p>
    </div>
  );
}

export default LocationPickerMap;
