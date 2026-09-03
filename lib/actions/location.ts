"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import {
  LOCATION_COOKIE,
  isValidPincode,
  getPincodeGeo,
  resolveServiceZone,
} from "@/lib/location";
import { checkDeliveryAvailability } from "@/lib/delivery-availability";
import type { DeliveryAvailability } from "@/lib/delivery-availability";

const NINETY_DAYS = 60 * 60 * 24 * 90;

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
  return checkDeliveryAvailability(productId, pincode);
}
