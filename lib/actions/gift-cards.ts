"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { requirePermission } from "@/lib/auth-guard";
import { revalidatePath } from "next/cache";
import { rateLimit, userKey } from "@/lib/rate-limit";
import { createAuditLog } from "@/lib/actions/audit";
import {
  generateGiftCardCode,
  getGiftCardState,
  normaliseGiftCardCode,
} from "@/lib/gift-cards";
import { toPaise } from "@/lib/commerce";
import { moneySchema, parseOrThrow } from "@/lib/validation";

/** Same shape of guard the coupon endpoint uses, for the same reason. */
const GIFT_CARD_ATTEMPT_LIMIT = 10;
const GIFT_CARD_ATTEMPT_WINDOW_MS = 60_000;

// ─── Admin ───────────────────────────────────

export async function issueGiftCard(input: {
  amount: number;
  issuedToEmail?: string;
  note?: string;
  expiresAt?: Date;
}) {
  const session = await requirePermission("order", "refund");

  // The finite/positive check was already here and correct. What it missed is
  // the ceiling: initialAmount is Decimal(10,2), so an amount of 1e9 passed
  // validation and then failed inside Prisma as a numeric-overflow error.
  const amount = parseOrThrow(moneySchema, input.amount);

  const card = await prisma.giftCard.create({
    data: {
      code: generateGiftCardCode(),
      initialAmount: amount,
      issuedToEmail: input.issuedToEmail?.trim() || null,
      note: input.note?.trim() || null,
      expiresAt: input.expiresAt ?? null,
      createdBy: session.user?.id ?? null,
    },
  });

  // Issuing stored value is exactly the kind of act that needs a trail.
  await createAuditLog({
    action: "CREATED",
    resource: "giftcard",
    resourceId: card.id,
    newData: { amount, issuedToEmail: card.issuedToEmail },
  });

  revalidatePath("/admin/gift-cards");
  return card;
}

export async function setGiftCardStatus(id: string, status: "ACTIVE" | "DISABLED") {
  await requirePermission("order", "refund");

  const card = await prisma.giftCard.update({ where: { id }, data: { status } });

  await createAuditLog({
    action: "UPDATED",
    resource: "giftcard",
    resourceId: id,
    newData: { status },
  });

  revalidatePath("/admin/gift-cards");
  return card;
}

export async function getGiftCards() {
  await requirePermission("order", "read");

  const cards = await prisma.giftCard.findMany({
    include: { transactions: { select: { amount: true } } },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  return cards.map((c) => {
    const spent = c.transactions.reduce((s, t) => s + Number(t.amount), 0);
    return {
      id: c.id,
      code: c.code,
      initialAmount: Number(c.initialAmount),
      balance: Number(c.initialAmount) + spent,
      status: c.status,
      issuedToEmail: c.issuedToEmail,
      note: c.note,
      expiresAt: c.expiresAt,
      createdAt: c.createdAt,
      usageCount: c.transactions.length,
    };
  });
}

// ─── Customer ────────────────────────────────

/**
 * Check a gift card at checkout.
 *
 * Rate limited by user id for the same reason applyCoupon is: unthrottled,
 * this endpoint answers "is this a real gift card?" for any string, which is
 * a way to enumerate stored value at speed.
 *
 * Every failure returns ONE wording. Distinguishing "no such card" from
 * "disabled" or "expired" would tell an attacker which codes exist.
 */
export async function checkGiftCard(code: string): Promise<{
  valid: boolean;
  code?: string;
  balance?: number;
  error?: string;
}> {
  const session = await auth();
  if (!session?.user?.id) return { valid: false, error: "Please sign in first" };

  if (
    !rateLimit(
      `giftCard:${userKey(session.user.id)}`,
      GIFT_CARD_ATTEMPT_LIMIT,
      GIFT_CARD_ATTEMPT_WINDOW_MS
    )
  ) {
    throw new Error("Too many gift card attempts — please try again in a minute");
  }

  const state = await getGiftCardState(normaliseGiftCardCode(code));
  if (!state || !state.usable) {
    return {
      valid: false,
      error: "That gift card can't be used. Check the code and try again.",
    };
  }

  return {
    valid: true,
    code: state.code,
    balance: state.balancePaise / 100,
  };
}

/**
 * What this card would actually put towards an order of `amountDue` rupees.
 * The checkout UI shows this; createOrder re-resolves it server-side, so this
 * figure can never grant more than the card holds.
 */
export async function quoteGiftCard(
  code: string,
  amountDue: number
): Promise<{ code: string; applied: number; remaining: number } | null> {
  const session = await auth();
  if (!session?.user?.id) return null;

  const state = await getGiftCardState(normaliseGiftCardCode(code));
  if (!state || !state.usable) return null;

  const duePaise = toPaise(amountDue);
  const appliedPaise = Math.max(0, Math.min(state.balancePaise, duePaise));

  return {
    code: state.code,
    applied: appliedPaise / 100,
    remaining: (state.balancePaise - appliedPaise) / 100,
  };
}
