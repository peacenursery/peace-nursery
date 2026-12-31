import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { toPaise } from "@/lib/commerce";
import { UserError } from "@/lib/user-error";

/**
 * Gift cards.
 *
 * A gift card is a TENDER, not a discount. It does not change what an order
 * costs — it pays part of the bill. That distinction runs through everything
 * here: `Order.total` is untouched, and `Order.giftCardAmount` reduces only
 * what Cashfree is asked to charge.
 *
 * Balance is derived (initialAmount + SUM(transactions)), never a mutable
 * column, so the card and its history cannot disagree.
 */

/** Ambiguous characters removed: someone reads these off a card by eye. */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 16;

/**
 * Generate a code with crypto randomness, not Math.random. A gift card code
 * IS money — a predictable one can be enumerated and spent.
 *
 * Rejection sampling keeps the distribution uniform; taking a raw byte modulo
 * 32 would be fine for a 32-character alphabet, but the guard costs nothing
 * and survives someone editing the alphabet to a non-power-of-two length.
 */
export function generateGiftCardCode(): string {
  const limit = 256 - (256 % CODE_ALPHABET.length);
  let out = "";
  while (out.length < CODE_LENGTH) {
    for (const byte of randomBytes(CODE_LENGTH)) {
      if (byte >= limit) continue;
      out += CODE_ALPHABET[byte % CODE_ALPHABET.length];
      if (out.length === CODE_LENGTH) break;
    }
  }
  // Grouped for legibility when read aloud or typed off a printed card.
  return out.match(/.{1,4}/g)!.join("-");
}

export function normaliseGiftCardCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}

export interface GiftCardState {
  id: string;
  code: string;
  balancePaise: number;
  status: string;
  expiresAt: Date | null;
  usable: boolean;
  reason?: string;
}

/**
 * Look a card up and say plainly whether it can be spent right now.
 *
 * Every rejection reason is deliberately the same shape, because a message
 * that distinguishes "no such card" from "disabled card" is an oracle for
 * enumerating valid codes. The caller shows one wording to the customer; the
 * detail here is for logs and admin screens.
 */
export async function getGiftCardState(
  code: string,
  now = new Date()
): Promise<GiftCardState | null> {
  const normalised = normaliseGiftCardCode(code);
  const card = await prisma.giftCard.findUnique({
    where: { code: normalised },
    include: { transactions: { select: { amount: true } } },
  });
  if (!card) return null;

  const spent = card.transactions.reduce(
    (sum, t) => sum + toPaise(Number(t.amount)),
    0
  );
  const balancePaise = toPaise(Number(card.initialAmount)) + spent;

  let reason: string | undefined;
  if (card.status !== "ACTIVE") reason = "This gift card is not active";
  else if (card.expiresAt && card.expiresAt < now) reason = "This gift card has expired";
  else if (balancePaise <= 0) reason = "This gift card has no balance left";

  return {
    id: card.id,
    code: card.code,
    balancePaise,
    status: card.status,
    expiresAt: card.expiresAt,
    usable: reason === undefined,
    reason,
  };
}

/**
 * How much of `amountDuePaise` this card can cover. Never more than the
 * balance, never more than the bill.
 */
export function applicableGiftCardPaise(
  balancePaise: number,
  amountDuePaise: number
): number {
  return Math.max(0, Math.min(balancePaise, amountDuePaise));
}

/**
 * Spend from a card for an order, INSIDE the caller's transaction — the same
 * pattern as coupon and points redemption, so a failure rolls the whole order
 * back rather than leaving a card debited for an order that never existed.
 *
 * Re-reads the balance under a per-card advisory lock: the amount quoted at
 * checkout was computed earlier, and the same card may have been spent on a
 * parallel order in between. Gift cards are bearer instruments — the same
 * code can legitimately be in two people's hands at once, which makes this
 * race far more likely than the coupon one.
 */
export async function spendGiftCardForOrder(
  tx: Prisma.TransactionClient,
  giftCardId: string,
  userId: string,
  orderId: string,
  amountPaise: number
): Promise<void> {
  if (amountPaise <= 0) return;

  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('giftcard:' || ${giftCardId}))`;

  const card = await tx.giftCard.findUnique({
    where: { id: giftCardId },
    include: { transactions: { select: { amount: true } } },
  });
  if (!card) throw new UserError("Gift card not found");
  if (card.status !== "ACTIVE") throw new UserError("This gift card is not active");
  if (card.expiresAt && card.expiresAt < new Date()) {
    throw new UserError("This gift card has expired");
  }

  const spent = card.transactions.reduce(
    (sum, t) => sum + toPaise(Number(t.amount)),
    0
  );
  const balancePaise = toPaise(Number(card.initialAmount)) + spent;

  if (balancePaise < amountPaise) {
    throw new UserError("This gift card no longer has enough balance");
  }

  await tx.giftCardTransaction.create({
    data: {
      giftCardId,
      userId,
      orderId,
      amount: -amountPaise / 100,
      reason: "SPEND",
    },
  });
}

/**
 * Return gift-card value after a refund. Idempotent through the unique
 * (giftCardId, orderId, reason) constraint, so refunding twice cannot
 * credit the card twice.
 */
export async function refundGiftCardForOrder(orderId: string): Promise<void> {
  const spends = await prisma.giftCardTransaction.findMany({
    where: { orderId, reason: "SPEND" },
    select: { giftCardId: true, userId: true, amount: true },
  });

  for (const spend of spends) {
    try {
      await prisma.giftCardTransaction.create({
        data: {
          giftCardId: spend.giftCardId,
          userId: spend.userId,
          orderId,
          // The spend was negative; returning it is its opposite.
          amount: Number(spend.amount) * -1,
          reason: "REFUND",
        },
      });
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (error as { code?: string }).code === "P2002"
      ) {
        continue; // already refunded
      }
      throw error;
    }
  }
}
