// Geocoding only. Distance Matrix was removed with the computed Quick ETA —
// delivery promises are now flat per-zone presets, so no routing call is made.
const GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json";


export type LatLng = { lat: number; lng: number };

export type GeocodeResult = LatLng & {
  city?: string;
  state?: string;
};

function serverKey(): string | null {
  return process.env.GOOGLE_MAPS_SERVER_API_KEY ?? null;
}

type GoogleComponent = {
  long_name: string;
  types: string[];
};

function pickComponent(
  components: GoogleComponent[],
  type: string
): string | undefined {
  return components.find((c) => c.types.includes(type))?.long_name;
}

/**
 * Geocode an Indian pincode to its centroid.
 * Returns null on any failure so callers fall back to pincode-only matching.
 */
export async function geocodePincode(
  pincode: string
): Promise<GeocodeResult | null> {
  const key = serverKey();
  if (!key) {
    console.warn("[maps] GOOGLE_MAPS_SERVER_API_KEY not set — skipping geocode");
    return null;
  }

  try {
    const url = `${GEOCODE_URL}?components=postal_code:${encodeURIComponent(
      pincode
    )}|country:IN&key=${encodeURIComponent(key)}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      console.warn(`[maps] geocode HTTP ${res.status} for ${pincode}`);
      return null;
    }

    const data = (await res.json()) as {
      status: string;
      results?: Array<{
        geometry: { location: { lat: number; lng: number } };
        address_components: GoogleComponent[];
      }>;
    };

    if (data.status !== "OK" || !data.results?.length) {
      console.warn(`[maps] geocode status ${data.status} for ${pincode}`);
      return null;
    }

    const top = data.results[0];
    return {
      lat: top.geometry.location.lat,
      lng: top.geometry.location.lng,
      city:
        pickComponent(top.address_components, "locality") ??
        pickComponent(top.address_components, "administrative_area_level_3"),
      state: pickComponent(top.address_components, "administrative_area_level_1"),
    };
  } catch (error) {
    console.warn("[maps] geocode failed", error);
    return null;
  }
}

