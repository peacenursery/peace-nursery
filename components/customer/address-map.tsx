"use client";

import { useEffect, useRef, useState } from "react";
import { Autocomplete } from "@base-ui/react/autocomplete";
import { Crosshair } from "lucide-react";
import { toast } from "sonner";
import { GoogleMap } from "@/components/shared/google-map";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ButtonSpinner } from "@/components/ui/loaders";
import { addressAt, addressParts, loadGoogle, type AddressParts } from "@/lib/google-maps";

type Point = { lat: number; lng: number };
type Suggestion = { id: string; name: string; detail: string; prediction: google.maps.places.PlacePrediction };

/** Close enough to pick a gate, not a neighbourhood. */
const PIN_ZOOM = 17;

const samePoint = (a: Point | null, b: Point) => !!a && Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lng - b.lng) < 1e-5;

/**
 * Search, drag or "Use my location" to put the pin on the gate. The pin stays
 * in the middle and the map moves under it, as in every delivery app.
 *
 * `onPick` runs twice for each spot: with the point alone, then with what
 * Google says is there (null when it doesn't know).
 */
export function AddressMap({
  start,
  pin,
  onPick,
  onFail,
}: {
  start: Point;
  pin: Point | null;
  onPick: (point: Point, parts?: AddressParts | null, placeId?: string) => void;
  onFail: () => void;
}) {
  const [map, setMap] = useState<google.maps.Map | null>(null);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Suggestion[]>([]);
  const [searchFailed, setSearchFailed] = useState(false);
  const [locating, setLocating] = useState(false);

  // The spot already handled, so settling on it again costs no second lookup.
  const handled = useRef<Point | null>(pin);
  const moved = useRef(pin !== null);
  const lookup = useRef(0);
  const session = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const pickRef = useRef(onPick);
  useEffect(() => {
    pickRef.current = onPick;
  });

  async function choose(point: Point, known?: () => Promise<{ parts: AddressParts; placeId: string }>) {
    const mine = ++lookup.current;
    handled.current = point;
    moved.current = true;
    pickRef.current(point);
    const place = await known?.();
    // Google often leaves the pincode out of a searched area; the pin has it.
    const here = place?.parts.pincode && place.parts.city ? null : await addressAt(point);
    if (mine !== lookup.current) return;
    const parts = place
      ? { area: place.parts.area || here?.area || "", city: place.parts.city || here?.city || "", state: place.parts.state || here?.state || "", pincode: place.parts.pincode || here?.pincode || "" }
      : here;
    pickRef.current(point, parts, place?.placeId);
  }
  const chooseRef = useRef(choose);
  useEffect(() => {
    chooseRef.current = choose;
  });

  function show(point: Point) {
    handled.current = point;
    map?.setCenter(point);
    map?.setZoom(PIN_ZOOM);
  }

  useEffect(() => {
    if (!map) return;
    let timer: ReturnType<typeof setTimeout>;
    const listeners = [
      map.addListener("dragstart", () => {
        moved.current = true;
      }),
      // A flick or a pinch settles more than once: one paid lookup per resting place.
      map.addListener("idle", () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          const centre = map.getCenter()?.toJSON();
          if (centre && moved.current && !samePoint(handled.current, centre)) void chooseRef.current(centre);
        }, 300);
      }),
    ];
    return () => {
      clearTimeout(timer);
      listeners.forEach((l) => l.remove());
    };
  }, [map]);

  useEffect(() => {
    const input = query.trim();
    if (input.length < 3) return;
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const { AutocompleteSuggestion, AutocompleteSessionToken } = await loadGoogle("places");
        // One token from the first letter to the pick makes the typing free.
        session.current ??= new AutocompleteSessionToken();
        const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input,
          sessionToken: session.current,
          includedRegionCodes: ["in"],
          locationBias: { center: start, radius: 50_000 },
        });
        if (stale) return;
        setSearchFailed(false);
        setFound(
          suggestions.flatMap(({ placePrediction: p }) =>
            p ? [{ id: p.placeId, name: p.mainText?.text ?? p.text.text, detail: p.secondaryText?.text ?? "", prediction: p }] : []
          )
        );
      } catch (error) {
        console.warn("[maps] place search failed", error);
        if (!stale) setSearchFailed(true);
      }
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query, start]);

  async function pickPlace(s: Suggestion) {
    setQuery("");
    setFound([]);
    session.current = null;
    try {
      const place = s.prediction.toPlace();
      // Only these two: the place's name would move us to a dearer price.
      await place.fetchFields({ fields: ["location", "addressComponents"] });
      const point = place.location?.toJSON();
      if (!point) throw new Error("no location");
      show(point);
      const components = (place.addressComponents ?? []).map((c) => ({ text: c.longText ?? "", types: c.types }));
      await choose(point, async () => ({ parts: addressParts(components, s.name), placeId: s.id }));
    } catch (error) {
      console.warn("[maps] place details failed", error);
      toast.error("Couldn't open that place. Drag the map to it instead.");
    }
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      toast.error("This browser can't share your location. Drag the map instead.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        const point = { lat: coords.latitude, lng: coords.longitude };
        show(point);
        void choose(point);
      },
      (error) => {
        setLocating(false);
        toast.error(
          error.code === error.PERMISSION_DENIED
            ? "Location is blocked for this site. Drag the map to your address instead."
            : "Couldn't get your location. Drag the map instead."
        );
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 }
    );
  }

  return (
    <>
      <div className="grid gap-1.5">
        <Label htmlFor="addr-search">Search your area or building</Label>
        <Autocomplete.Root
          items={query.trim().length < 3 ? [] : found}
          value={query}
          onValueChange={(value, { reason }) => reason !== "item-press" && setQuery(value)}
          itemToStringValue={(s: Suggestion) => s.name}
          filter={null}
          autoHighlight="always"
        >
          <Autocomplete.Input
            id="addr-search"
            placeholder="Area, street or building"
            autoComplete="off"
            // Enter picks a place here; it must not send the half-filled form.
            onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
            render={<Input />}
          />
          <Autocomplete.Portal>
            <Autocomplete.Positioner sideOffset={6} className="z-[60] w-(--anchor-width)">
              <Autocomplete.Popup className="overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg data-empty:hidden">
                <Autocomplete.List>
                  {(s: Suggestion) => (
                    <Autocomplete.Item
                      key={s.id}
                      value={s}
                      onClick={() => void pickPlace(s)}
                      className="min-h-11 cursor-pointer border-b px-3.5 py-2.5 text-sm outline-none last:border-b-0 data-highlighted:bg-muted"
                    >
                      <span className="block font-medium">{s.name}</span>
                      <span className="block text-muted-foreground">{s.detail}</span>
                    </Autocomplete.Item>
                  )}
                </Autocomplete.List>
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
        {searchFailed && <p className="text-xs text-muted-foreground">Search isn&apos;t working right now. Drag the map instead.</p>}
      </div>

      <div className="relative min-h-52 flex-1 overflow-hidden rounded-inset border">
        <GoogleMap
          options={{ center: pin ?? start, zoom: pin ? PIN_ZOOM : 14, scrollwheel: true }}
          onMap={setMap}
          onFail={onFail}
          className="absolute inset-0"
        />
        {map && (
          <>
            {/* Above the map, but must not catch the drag. */}
            <div className="pointer-events-none absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-full flex-col items-center">
              <span className="mb-1.5 rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium whitespace-nowrap text-background">
                Put this on your gate
              </span>
              <svg width="34" height="42" viewBox="0 0 38 46" aria-hidden>
                <path d="M19 45S36 29 36 18A17 17 0 0 0 2 18C2 29 19 45 19 45z" className="fill-primary stroke-white" strokeWidth="2" />
                <circle cx="19" cy="18" r="6" fill="#fff" />
              </svg>
            </div>
            <Button
              type="button"
              variant="outline"
              className="absolute right-3 bottom-8 bg-card text-primary shadow"
              onClick={useMyLocation}
              disabled={locating}
              aria-busy={locating}
            >
              <ButtonSpinner pending={locating}>
                <Crosshair className="size-4" data-icon="inline-start" />
              </ButtonSpinner>
              Use my location
            </Button>
          </>
        )}
      </div>
    </>
  );
}
