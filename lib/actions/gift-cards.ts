"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { requirePermission } from "@/lib/auth-guard";
import { rateLimit, userKey } from "@/lib/rate-limit";
import { createAuditLog } from "@/lib/actions/audit";
import { invalidateGiftCards } from "@/lib/cache/invalidate";
import {
  generateGiftCardCode,
  getGiftCardState,
  normaliseGiftCardCode,
} from "@/lib/gift-cards";
import { toPaise } from "@/lib/commerce";
import {
  idSchema,
  moneySchema,
  optionalEmailSchema,
  optionalTextSchema,
  parseOrError,
  parseOrThrow,
  stripNullBytes,
} from "@/lib/validation";

const giftCardCodeSchema = z
  .string({ message: "A gift card code is required" })
  .transform(stripNullBytes)
  .transform((s) => normaliseGiftCardCode(s))
  .pipe(
    z
      .string()
      .min(4, "That gift card code is not valid")
      .max(40, "That gift card code is too long")
      .regex(/^[A-Z0-9-]+$/, "That gift card code is not valid"),
  );

const giftCardStatusSchema = z.enum(["ACTIVE", "DISABLED"], {
  message: "That gift card status is not valid",
});

const issueGiftCardSchema = z
  .object({
    amount: moneySchema,
    issuedToEmail: optionalEmailSchema().optional(),
    note: optionalTextSchema(500).optional(),
    expiresAt: z
      .union([z.date(), z.string(), z.null()])
      .transform((v, ctx) => {
        if (v === null || v === undefined || v === "") return null;
        const d = v instanceof Date ? v : new Date(v);
        if (Number.isNaN(d.getTime())) {
          ctx.addIssue({ code: "custom", message: "That expiry date is not valid" });
          return z.NEVER;
        }
        return d;
      })
      .optional()
      .nullable(),
  })
  .strip();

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
  const fields = parseOrThrow(issueGiftCardSchema, input ?? {});

  const card = await prisma.giftCard.create({
    data: {
      code: generateGiftCardCode(),
      initialAmount: fields.amount,
      issuedToEmail: fields.issuedToEmail ?? null,
      note: fields.note ?? null,
      expiresAt: fields.expiresAt ?? null,
      createdBy: session.user?.id ?? null,
    },
  });

  // Issuing stored value is exactly the kind of act that needs a trail.
  await createAuditLog({
    action: "CREATED",
    resource: "giftcard",
    resourceId: card.id,
    newData: { amount: fields.amount, issuedToEmail: card.issuedToEmail },
  });

  invalidateGiftCards();
  return card;
}

export async function setGiftCardStatus(id: string, status: "ACTIVE" | "DISABLED") {
  await requirePermission("order", "refund");

  const cardId = parseOrThrow(idSchema, id);
  const nextStatus = parseOrThrow(giftCardStatusSchema, status);

  const card = await prisma.giftCard.update({
    where: { id: cardId },
    data: { status: nextStatus },
  });

  await createAuditLog({
    action: "UPDATED",
    resource: "giftcard",
    resourceId: cardId,
    newData: { status: nextStatus },
  });

  invalidateGiftCards();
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

  // One wording for bad shape and unknown/unusable cards — distinguishing
  // them would tell an attacker which codes exist.
  const parsed = parseOrError(giftCardCodeSchema, code);
  if (!parsed.success) {
    return {
      valid: false,
      error: "That gift card can't be used. Check the code and try again.",
    };
  }

  const state = await getGiftCardState(parsed.data);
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

  const parsed = parseOrError(giftCardCodeSchema, code);
  if (!parsed.success) return null;

  const dueParsed = parseOrError(
    z
      .number()
      .finite("That amount is not a valid number")
      .min(0, "That amount cannot be negative")
      .max(99_999_999.99, "That amount is too large"),
    amountDue,
  );
  if (!dueParsed.success) return null;

  const state = await getGiftCardState(parsed.data);
  if (!state || !state.usable) return null;

  const duePaise = toPaise(dueParsed.data);
  const appliedPaise = Math.max(0, Math.min(state.balancePaise, duePaise));

  return {
    code: state.code,
    applied: appliedPaise / 100,
    remaining: (state.balancePaise - appliedPaise) / 100,
  };
}
