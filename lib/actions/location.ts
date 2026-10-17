"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { LOCATION_COOKIE, getPincodeGeo } from "@/lib/location";
import { coverageStatus, resolveCoverage, type CoverageStatus } from "@/lib/coverage";
import { checkDeliveryAvailability } from "@/lib/delivery-availability";
import type { DeliveryAvailability } from "@/lib/delivery-availability";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import {
  emailSchema,
  idSchema,
  parseOrError,
  pincodeSchema,
  stripNullBytes,
} from "@/lib/validation";

const NINETY_DAYS = 60 * 60 * 24 * 90;

// These actions are public and unauthenticated by design — they serve
// logged-out visitors — so they can't be gated behind a session. A basic
// per-caller, in-process limiter (lib/rate-limit.ts) is the proportionate
// guard against one client hammering geocode-adjacent lookups; it is not
// meant to stop a determined, IP-rotating attacker.
const RATE_LIMIT_WINDOW_MS = 60_000;
const SET_LOCATION_LIMIT = 20;
const CHECK_DELIVERY_LIMIT = 30;
const WAITLIST_LIMIT = 5;

export type SetLocationResult =
  | { ok: true; pincode: string; status: CoverageStatus }
  | { ok: false; error: string };

/**
 * Store the visitor's pincode and report what it can buy.
 * Deliberately not httpOnly: a pincode is not a secret, and the checker
 * prefills from it without a server roundtrip.
 */
export async function setLocation(pincode: string): Promise<SetLocationResult> {
  const parsed = parseOrError(pincodeSchema, pincode);
  if (!parsed.success) {
    return { ok: false, error: parsed.error };
  }
  const trimmed = parsed.data;

  const key = `setLocation:${await clientKey()}`;
  if (!rateLimit(key, SET_LOCATION_LIMIT, RATE_LIMIT_WINDOW_MS)) {
    return { ok: false, error: "Too many requests — please try again in a moment" };
  }

  const geo = await getPincodeGeo(trimmed);
  const coverage = await resolveCoverage(trimmed, geo?.lat, geo?.lng);

  const store = await cookies();
  store.set(
    LOCATION_COOKIE,
    encodeURIComponent(JSON.stringify({ pincode: trimmed, lat: geo?.lat, lng: geo?.lng })),
    {
      maxAge: NINETY_DAYS,
      sameSite: "lax",
      path: "/",
      httpOnly: false,
    }
  );

  // What a pincode can buy decides every grid on the site.
  revalidatePath("/", "layout");
  return { ok: true, pincode: trimmed, status: coverageStatus(coverage) };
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
    return { available: false, reason: "Too many requests — please try again shortly" };
  }

  const productParsed = parseOrError(idSchema, productId);
  if (!productParsed.success) {
    return { available: false, reason: productParsed.error };
  }
  const pincodeParsed = parseOrError(pincodeSchema, pincode);
  if (!pincodeParsed.success) {
    return { available: false, reason: pincodeParsed.error };
  }

  return checkDeliveryAvailability(productParsed.data, pincodeParsed.data);
}

/** An email address or a 10-digit Indian mobile number. */
const waitlistContactSchema = z
  .string()
  .transform((s) => stripNullBytes(s).trim())
  .pipe(
    z.union([
      z.string().regex(/^[6-9][0-9]{9}$/, "Enter an email or a 10-digit mobile number"),
      emailSchema,
    ])
  );

/**
 * "Tell me when you deliver here." Each row is a vote for where to recruit
 * the next outlet (docs/MARKETPLACE_PLAN.md §9.1).
 */
export async function joinWaitlist(
  pincode: string,
  contact: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const pin = parseOrError(pincodeSchema, pincode);
  if (!pin.success) return { ok: false, error: pin.error };
  const who = parseOrError(waitlistContactSchema, contact);
  if (!who.success) return { ok: false, error: who.error };

  if (!rateLimit(`waitlist:${await clientKey()}`, WAITLIST_LIMIT, RATE_LIMIT_WINDOW_MS)) {
    return { ok: false, error: "Too many requests — please try again in a moment" };
  }

  const userId = (await auth())?.user.id ?? null;
  // Joining twice is a no-op, not an error: the customer asked for the same
  // thing again.
  await prisma.areaWaitlist.upsert({
    where: { pincode_contact: { pincode: pin.data, contact: who.data } },
    update: {},
    create: { pincode: pin.data, contact: who.data, userId },
  });
  return { ok: true };
}
