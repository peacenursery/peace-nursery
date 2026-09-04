const GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json";
const DISTANCE_URL = "https://maps.googleapis.com/maps/api/distancematrix/json";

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

/**
 * Driving time in minutes between two points.
 * Cached in-process: a warehouse does not move and a pincode centroid does
 * not either, so the same pair is billed once per server lifetime.
 */
const travelCache = new Map<string, number>();

export async function travelMinutes(
  origin: LatLng,
  destination: LatLng
): Promise<number | null> {
  const key = serverKey();
  if (!key) return null;

  const cacheKey = `${origin.lat},${origin.lng}|${destination.lat},${destination.lng}`;
  const cached = travelCache.get(cacheKey);
  if (cached !== undefined) return cached;

  try {
    const url =
      `${DISTANCE_URL}?origins=${origin.lat},${origin.lng}` +
      `&destinations=${destination.lat},${destination.lng}` +
      `&mode=driving&key=${encodeURIComponent(key)}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      console.warn(`[maps] distance HTTP ${res.status}`);
      return null;
    }

    const data = (await res.json()) as {
      status: string;
      rows?: Array<{
        elements: Array<{ status: string; duration?: { value: number } }>;
      }>;
    };

    const element = data.rows?.[0]?.elements?.[0];
    if (data.status !== "OK" || element?.status !== "OK" || !element.duration) {
      console.warn(`[maps] distance status ${data.status}/${element?.status}`);
      return null;
    }

    const minutes = Math.round(element.duration.value / 60);
    travelCache.set(cacheKey, minutes);
    return minutes;
  } catch (error) {
    console.warn("[maps] distance failed", error);
    return null;
  }
}
