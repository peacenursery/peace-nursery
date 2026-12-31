"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { isRiderAt } from "@/lib/outlet-guard";
import { recordAudit } from "@/lib/audit";
import { rateLimit, userKey } from "@/lib/rate-limit";
import { idSchema, optionalTextSchema, parseOrThrow } from "@/lib/validation";
import {
  codOnlineStatus,
  completeDelivery,
  createCodPaymentLink,
  createCodQr,
  failDelivery,
  resendDeliveryCode,
  startDelivery,
} from "@/lib/deliveries";
import { DELIVERY_FAIL_REASONS, DELIVERY_PROOF_REASONS } from "@/lib/constants";
import { UserError } from "@/lib/user-error";

/**
 * The rider's app (docs/MARKETPLACE_PLAN.md §9.4). A rider touches only a
 * delivery given to them, at an outlet they still deliver for: the lib
 * functions match on riderId, and the membership is checked here so a
 * rider who has left the outlet can't finish its drops.
 */
async function requireRiderFor(deliveryId: string) {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Unauthorized: sign-in required");
  const id = parseOrThrow(idSchema, deliveryId);
  const delivery = await prisma.delivery.findFirst({
    where: { id, riderId: session.user.id },
    select: { outletId: true },
  });
  if (!delivery?.outletId || !(await isRiderAt(session.user.id, delivery.outletId))) {
    throw new UserError("This delivery isn't with you");
  }
  return { riderId: session.user.id, deliveryId: id };
}

function refresh() {
  // Every screen of the app: Today, the list, each delivery, map, cash.
  revalidatePath("/rider", "layout");
}

export async function startRiderDelivery(deliveryId: string) {
  const { riderId, deliveryId: id } = await requireRiderFor(deliveryId);
  await startDelivery(id, riderId);
  await recordAudit({ action: "DELIVERY_STATUS", resource: "delivery", resourceId: id, newData: { status: "OUT_FOR_DELIVERY" } });
  refresh();
}

const completeSchema = z.object({
  otp: z.string().regex(/^\d{4}$/, "The OTP is 4 digits").optional(),
  proofPhoto: z.string().max(300).optional(),
  proofReason: z.enum(DELIVERY_PROOF_REASONS).optional(),
  cod: z.enum(["CASH", "UPI"]).optional(),
});

export async function completeRiderDelivery(
  deliveryId: string,
  input: { otp?: string; proofPhoto?: string; proofReason?: string; cod?: "CASH" | "UPI" }
) {
  const { riderId, deliveryId: id } = await requireRiderFor(deliveryId);
  // Four digits are guessable by brute force; the per-delivery try count is
  // the real limit, this just stops hammering across deliveries.
  if (!rateLimit(`otp:${userKey(riderId)}`, 20, 60_000)) throw new UserError("Too many tries. Wait a minute.");
  const data = parseOrThrow(completeSchema, input);
  await completeDelivery({
    deliveryId: id,
    riderId,
    ...(data.otp ? { otp: data.otp } : {}),
    ...(!data.otp && data.proofPhoto && data.proofReason
      ? { proof: { photo: data.proofPhoto, note: data.proofReason } }
      : {}),
    ...(data.cod ? { cod: data.cod } : {}),
  });
  await recordAudit({
    action: "DELIVERY_STATUS",
    resource: "delivery",
    resourceId: id,
    newData: { status: "DELIVERED", by: data.otp ? "otp" : "photo", cod: data.cod ?? null },
  });
  refresh();
}

const failSchema = z.object({
  reason: z.enum(DELIVERY_FAIL_REASONS),
  note: optionalTextSchema(300).optional(),
});

export async function failRiderDelivery(deliveryId: string, input: { reason: string; note?: string }) {
  const { riderId, deliveryId: id } = await requireRiderFor(deliveryId);
  const data = parseOrThrow(failSchema, input);
  const reason = data.note ? `${data.reason}: ${data.note}` : data.reason;
  await failDelivery(id, { riderId }, reason);
  await recordAudit({ action: "DELIVERY_FAILED", resource: "delivery", resourceId: id, newData: { reason } });
  refresh();
}

export async function sendCodPaymentLink(deliveryId: string): Promise<string> {
  const { riderId, deliveryId: id } = await requireRiderFor(deliveryId);
  return createCodPaymentLink(id, riderId);
}

/** The UPI QR the customer scans to pay a COD order online at the door. */
export async function showCodQr(deliveryId: string): Promise<{ image: string; amountPaise: number; paid: boolean }> {
  const { riderId, deliveryId: id } = await requireRiderFor(deliveryId);
  return createCodQr(id, riderId);
}

const STATUS_POLLS = 40; // per minute: one every few seconds is plenty
const STATUS_WINDOW_MS = 60_000;

/** Polled by the rider's screen while the QR is up. Each call asks Cashfree. */
export async function checkCodOnlinePaid(deliveryId: string): Promise<{ paid: boolean }> {
  const { riderId, deliveryId: id } = await requireRiderFor(deliveryId);
  if (!rateLimit(`codStatus:${userKey(riderId)}`, STATUS_POLLS, STATUS_WINDOW_MS)) return { paid: false };
  return codOnlineStatus(id, riderId);
}

/** The customer can't find the delivery code: WhatsApp it to them again. */
export async function resendRiderDeliveryCode(deliveryId: string) {
  const { riderId, deliveryId: id } = await requireRiderFor(deliveryId);
  if (!rateLimit(`code-resend:${id}`, 3, 10 * 60_000)) throw new UserError("Sent already. Wait a few minutes.");
  return resendDeliveryCode(id, riderId);
}
