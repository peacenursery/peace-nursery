"use client";

import { useEffect, useRef, useState } from "react";
import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
import { Input } from "@/components/ui/input";

export type PlaceSelection = {
  addressLine1: string;
  city: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  googlePlaceId: string;
};

/**
 * Address autocomplete backed by Google Places.
 *
 * Populating latitude/longitude/googlePlaceId matters beyond convenience:
 * those columns exist on Address and were never filled by the UI, and
 * resolveServiceZone uses coordinates for H3 and radius matching when a
 * pincode is not in a zone's explicit list. A typed address gives us the
 * pincode only; a picked one gives us the point.
 *
 * Degrades to a plain text input when the key is missing or the SDK fails to
 * load — the customer can always type the address by hand, and rural Indian
 * addresses are frequently not in Places at all.
 */
export function GooglePlacesInput({
  value,
  onChange,
  onSelect,
  placeholder = "Start typing your address…",
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  onSelect: (place: PlaceSelection) => void;
  placeholder?: string;
  id?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!key || !inputRef.current) {
      setFailed(true);
      return;
    }

    let cancelled = false;

    // js-api-loader v2 dropped the Loader-instance API for a standalone
    // importLibrary plus one-time setOptions.
    setOptions({ key, v: "weekly" });

    importLibrary("places")
      .then(() => {
        if (cancelled || !inputRef.current) return;

        const autocomplete = new google.maps.places.Autocomplete(inputRef.current!, {
          // India only: this is a single-country business, and the restriction
          // both improves the suggestions and reduces billable requests.
          componentRestrictions: { country: "in" },
          fields: ["address_components", "geometry", "place_id", "formatted_address"],
        });

        autocomplete.addListener("place_changed", () => {
          const place = autocomplete.getPlace();
          if (!place.geometry?.location || !place.address_components) return;

          const part = (type: string) =>
            place.address_components?.find((c) => c.types.includes(type))?.long_name ?? "";

          // Places splits the street across several component types and does
          // not always return all of them, so the line is rebuilt from the
          // parts that are present rather than assuming a fixed shape.
          const line = [part("street_number"), part("route"), part("sublocality_level_1")]
            .filter(Boolean)
            .join(", ");

          onSelect({
            addressLine1: line || place.formatted_address || "",
            city: part("locality") || part("administrative_area_level_3"),
            state: part("administrative_area_level_1"),
            pincode: part("postal_code"),
            latitude: place.geometry.location.lat(),
            longitude: place.geometry.location.lng(),
            googlePlaceId: place.place_id ?? "",
          });
        });

        setReady(true);
      })
      .catch((error: unknown) => {
        console.warn("[places] failed to load", error);
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [onSelect]);

  return (
    <div className="space-y-1">
      <Input
        id={id}
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
      />
      {failed && (
        <p className="text-xs text-muted-foreground">
          Address suggestions are unavailable — type your address and fill the
          fields below.
        </p>
      )}
      {ready && (
        <p className="text-xs text-muted-foreground">
          Pick a suggestion to fill the rest automatically, or type it yourself.
        </p>
      )}
    </div>
  );
}
