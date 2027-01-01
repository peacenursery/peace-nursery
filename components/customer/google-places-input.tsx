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

declare global {
  interface Window {
    /** Google calls this when the Maps key is invalid, referrer-blocked or
     *  over quota. It is the only signal for that failure — the SDK still
     *  resolves `importLibrary`, so without this hook the broken Autocomplete
     *  stays wired and shows Google's own "Oops! Something went wrong."
     *  dropdown under the field. */
    gm_authFailure?: () => void;
  }
}

/** Remove any Autocomplete suggestion dropdowns Google has appended to <body>
 *  — including its error state — once the widget is known to be broken. */
function purgePacContainers() {
  if (typeof document === "undefined") return;
  document.querySelectorAll(".pac-container").forEach((node) => node.remove());
}

/**
 * Address autocomplete backed by Google Places.
 *
 * Populating latitude/longitude/googlePlaceId matters beyond convenience:
 * those columns exist on Address and were never filled by the UI, and
 * resolveCoverage uses coordinates for H3 and radius matching when a
 * pincode is not in a zone's explicit list.
 *
 * Degrades to a plain text input when the key is missing, the SDK fails to
 * load, or the key is rejected at request time (gm_authFailure) — the
 * customer can always type the address, and the map pin below is the
 * authoritative location anyway.
 */
export function GooglePlacesInput({
  value,
  onChange,
  onSelect,
  placeholder = "Start typing your address…",
  id,
  required,
}: {
  value: string;
  onChange: (value: string) => void;
  onSelect: (place: PlaceSelection) => void;
  placeholder?: string;
  id?: string;
  required?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  // Keep the latest callbacks in refs so the setup effect can run exactly
  // once. Depending on `onSelect` directly re-ran this effect on every parent
  // render, stacking a new Autocomplete + listener + dropdown each time.
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!key || !inputRef.current) {
      setFailed(true);
      return;
    }

    let cancelled = false;
    let autocomplete: google.maps.places.Autocomplete | null = null;

    const fail = () => {
      if (cancelled) return;
      setFailed(true);
      setReady(false);
      purgePacContainers();
    };
    window.gm_authFailure = fail;

    setOptions({ key, v: "weekly" });

    importLibrary("places")
      .then(() => {
        if (cancelled || !inputRef.current) return;

        autocomplete = new google.maps.places.Autocomplete(inputRef.current, {
          componentRestrictions: { country: "in" },
          fields: [
            "address_components",
            "geometry",
            "place_id",
            "formatted_address",
          ],
        });

        autocomplete.addListener("place_changed", () => {
          const place = autocomplete!.getPlace();
          if (!place.geometry?.location || !place.address_components) return;

          const part = (type: string) =>
            place.address_components?.find((c) => c.types.includes(type))
              ?.long_name ?? "";

          const line = [
            part("street_number"),
            part("route"),
            part("sublocality_level_1"),
          ]
            .filter(Boolean)
            .join(", ");

          onSelectRef.current({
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
        fail();
      });

    return () => {
      cancelled = true;
      if (window.gm_authFailure === fail) delete window.gm_authFailure;
      if (autocomplete) google.maps.event.clearInstanceListeners(autocomplete);
      purgePacContainers();
    };
  }, []);

  return (
    <div className="space-y-1">
      <Input
        id={id}
        required={required}
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
      />
      {failed ? (
        <p className="text-xs text-muted-foreground">
          Address suggestions are unavailable — type your address here and set
          the exact spot on the map above.
        </p>
      ) : ready ? (
        <p className="text-xs text-muted-foreground">
          Pick a suggestion to fill the rest automatically, or type it yourself.
        </p>
      ) : null}
    </div>
  );
}
