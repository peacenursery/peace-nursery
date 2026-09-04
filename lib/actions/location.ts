"use server";

import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import {
  LOCATION_COOKIE,
  isValidPincode,
  getPincodeGeo,
  resolveServiceZone,
} from "@/lib/location";
import { checkDeliveryAvailability } from "@/lib/delivery-availability";
import type { DeliveryAvailability } from "@/lib/delivery-availability";
import { rateLimit } from "@/lib/rate-limit";

const NINETY_DAYS = 60 * 60 * 24 * 90;

// These two actions are public and unauthenticated by design — they serve
// logged-out visitors — so they can't be gated behind a session. A basic
// per-IP, in-process limiter (see lib/rate-limit.ts) is the proportionate
// guard against one client hammering geocode-adjacent lookups; it is not
// meant to stop a determined, IP-rotating attacker.
const RATE_LIMIT_WINDOW_MS = 60_000;
const SET_LOCATION_LIMIT = 20;
const CHECK_DELIVERY_LIMIT = 30;

// Fallback identity for the rate limiter when no proxy has set
// x-forwarded-for/x-real-ip (the dev server, or any deployment not sitting
// behind a header-setting proxy). Without this, every visitor in that
// situation shares the literal key "unknown" and a single bucket throttles
// the entire site after 20 calls/minute — a self-inflicted denial of
// service on an anonymous flow, worse than having no limiter at all.
//
// An opaque per-browser id in a short-lived cookie is the right identifier
// here: it's available in exactly the case we need it (same-origin browser
// call to a Server Action, which can set cookies), and it's scoped to one
// browser the way the limiter intends. It is not attacker-proof — a script
// that discards cookies gets a fresh id (and bucket) every call — but that
// is no worse than today's collapsed-to-one-bucket behavior for that case,
// and this limiter was never meant to stop a determined attacker (see
// above). It only has to stop legitimate visitors from throttling each
// other.
const ANON_ID_COOKIE = "pn_rl_id";
const ANON_ID_MAX_AGE = 60 * 60 * 24; // 1 day — just needs to outlive a burst

async function anonId(): Promise<string> {
  const store = await cookies();
  const existing = store.get(ANON_ID_COOKIE)?.value;
  if (existing) return existing;

  const id = crypto.randomUUID();
  store.set(ANON_ID_COOKIE, id, {
    maxAge: ANON_ID_MAX_AGE,
    sameSite: "lax",
    path: "/",
    httpOnly: true,
  });
  return id;
}

async function clientKey(): Promise<string> {
  const store = await headers();
  const forwarded = store.get("x-forwarded-for");
  if (forwarded) return `ip:${forwarded.split(",")[0]!.trim()}`;
  const realIp = store.get("x-real-ip");
  if (realIp) return `ip:${realIp}`;
  return `anon:${await anonId()}`;
}

export type SetLocationResult =
  | { ok: true; pincode: string; zoneName: string | null }
  | { ok: false; error: string };

/**
 * Store the visitor's pincode and the zone it resolves to.
 * Deliberately not httpOnly: a pincode is not a secret, and the checker
 * prefills from it without a server roundtrip.
 */
export async function setLocation(pincode: string): Promise<SetLocationResult> {
  const trimmed = pincode.trim();
  if (!isValidPincode(trimmed)) {
    return { ok: false, error: "Enter a valid 6-digit pincode" };
  }

  const key = `setLocation:${await clientKey()}`;
  if (!rateLimit(key, SET_LOCATION_LIMIT, RATE_LIMIT_WINDOW_MS)) {
    return { ok: false, error: "Too many requests — please try again in a moment" };
  }

  const geo = await getPincodeGeo(trimmed);
  const zone = await resolveServiceZone(
    trimmed,
    geo?.lat ?? undefined,
    geo?.lng ?? undefined
  );

  const store = await cookies();
  store.set(
    LOCATION_COOKIE,
    encodeURIComponent(
      JSON.stringify({
        pincode: trimmed,
        lat: geo?.lat,
        lng: geo?.lng,
        zoneId: zone?.id,
      })
    ),
    {
      maxAge: NINETY_DAYS,
      sameSite: "lax",
      path: "/",
      httpOnly: false,
    }
  );

  revalidatePath("/", "layout");
  return { ok: true, pincode: trimmed, zoneName: zone?.name ?? null };
}

export async function clearLocation(): Promise<void> {
  const store = await cookies();
  store.delete(LOCATION_COOKIE);
  revalidatePath("/", "layout");
}

export async function checkDeliveryAvailabilityAction(
  productId: string,
  pincode: string
): Promise<DeliveryAvailability> {
  const key = `checkDelivery:${await clientKey()}`;
  if (!rateLimit(key, CHECK_DELIVERY_LIMIT, RATE_LIMIT_WINDOW_MS)) {
    const reason = "Too many requests — please try again shortly";
    return {
      zone: null,
      standard: { available: false, reason },
      quick: { available: false, reason },
    };
  }

  return checkDeliveryAvailability(productId, pincode);
}
