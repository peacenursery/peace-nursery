import { importLibrary, setOptions } from "@googlemaps/js-api-loader";

declare global {
  interface Window {
    /** Google calls this when the key is wrong, blocked for this site or over its limit. Nothing else reports that. */
    gm_authFailure?: () => void;
  }
}

const listeners = new Set<() => void>();
let started = false;
let broken = false;

/** Runs when Google refuses the key, straight away if it already has. Returns the unsubscribe. */
export function onMapsRefused(listener: () => void) {
  if (broken) listener();
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Google's map code, loaded once per visit. Rejects when it can't load. */
export const loadGoogle: typeof importLibrary = (library) => {
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!key) return Promise.reject(new Error("NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is not set"));
  if (!started) {
    started = true;
    window.gm_authFailure = () => {
      broken = true;
      listeners.forEach((listener) => listener());
    };
    setOptions({ key, v: "weekly", region: "IN" });
  }
  return importLibrary(library);
};

export type AddressParts = { area: string; city: string; state: string; pincode: string };
type Component = { text: string; types: string[] };

/**
 * The parts of an address from Google's list, nearest first. `name` is what
 * the customer picked in the search, and leads the area line.
 */
export function addressParts(components: Component[], name = ""): AddressParts {
  const part = (...types: string[]) => {
    for (const type of types) {
      const found = components.find((c) => c.types.includes(type) && c.text);
      if (found) return found.text;
    }
    return "";
  };
  const city = part("locality", "administrative_area_level_3", "administrative_area_level_2");
  const area = [name, part("route"), part("sublocality_level_2", "neighborhood"), part("sublocality_level_1", "sublocality")];
  return {
    area: [...new Set(area)].filter((a) => a && a !== city && a !== "Unnamed Road").join(", ").slice(0, 200),
    city,
    state: part("administrative_area_level_1"),
    pincode: part("postal_code").replace(/\s/g, ""),
  };
}

/** What Google knows about a point, or null. Never throws: a failed lookup must not cost the customer their pin. */
export async function addressAt(point: { lat: number; lng: number }): Promise<AddressParts | null> {
  try {
    const { Geocoder } = await loadGoogle("geocoding");
    // A refused key can resolve to undefined instead of rejecting.
    const results = (await new Geocoder().geocode({ location: point }))?.results ?? [];
    const components = results.flatMap((r) => r.address_components ?? []);
    return components.length ? addressParts(components.map((c) => ({ text: c.long_name, types: c.types }))) : null;
  } catch (error) {
    console.warn("[maps] address lookup failed", error);
    return null;
  }
}
