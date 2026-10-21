import "server-only";
import { prisma } from "@/lib/prisma";
import { razorpay } from "@/lib/razorpay";
import { toPaise } from "@/lib/commerce/money";
import { createNotification } from "@/lib/notify";
import { daysAgo } from "@/lib/outlet-products";
import {
  COD_DEBT_DAYS,
  DEFAULT_COMMISSION_PERCENT,
  DELIVERY_STATUSES,
  GATEWAY_FEE_RATE,
  GST_ON_COMMISSION_RATE,
  LEDGER_KINDS as L,
  OUTLET_TYPES,
  PRODUCT_KINDS,
  RETURN_WINDOW_HOURS,
  TCS_RATE,
  TDS_RATE,
} from "@/lib/constants";

/**
 * Money between Peace Nursery and its partner outlets (plan §8). Own outlets
 * never appear here: their money is Peace Nursery's.
 *
 * The ledger (OutletLedgerEntry) is the truth; Razorpay Route is how a
 * positive balance reaches the outlet's bank. Each partner delivery earns
 * once, when it is DELIVERED — re-routes and cancellations before that never
 * touch the ledger, so nothing has to be reversed for them. The transfer goes
 * out of a customer payment straight away, on hold until the return window
 * closes, and Razorpay releases it itself. Cash the outlet's rider kept is a
 * debit netted from the next transfer.
 */

export type EarningLine = {
  kind: string;
  unitPaise: number;
  quantity: number;
  /** Per unit, for a platform line. */
  supplyPaise: number | null;
  commissionPercent: number;
};

/**
 * What one delivery owes the outlet, in paise (plan §8.2):
 *
 *     Σ outlet-product lines − commission − GST on it − TCS − TDS
 *   + Σ supply price × qty for platform lines
 *   + the delivery fee
 *   − gateway fee on its own lines and fee (not when paid in cash)
 *
 * Platform-funded discounts never reduce it: lines count at the price sold.
 */
export function deliveryEarning(lines: EarningLine[], feePaise: number, online: boolean) {
  let earning = feePaise;
  let gatewayBase = feePaise;
  const perLine = lines.map((l) => {
    if (l.kind === PRODUCT_KINDS.OUTLET) {
      const value = l.unitPaise * l.quantity;
      const commission = Math.round((value * l.commissionPercent) / 100);
      const tax =
        Math.round(commission * GST_ON_COMMISSION_RATE) + Math.round(value * TCS_RATE) + Math.round(value * TDS_RATE);
      earning += value - commission - tax;
      gatewayBase += value;
      return { commission, supplyPaise: null };
    }
    earning += (l.supplyPaise ?? 0) * l.quantity;
    return { commission: null, supplyPaise: l.supplyPaise };
  });
  const gateway = online ? Math.round(gatewayBase * GATEWAY_FEE_RATE) : 0;
  return { earning: earning - gateway, gateway, lines: perLine };
}

/** An outlet's balance in paise: positive, Peace Nursery owes it. */
export async function outletBalance(outletId: string): Promise<number> {
  const sum = await prisma.outletLedgerEntry.aggregate({ where: { outletId }, _sum: { amount: true } });
  return sum._sum.amount ?? 0;
}

const isUniqueViolation = (error: unknown) => (error as { code?: string })?.code === "P2002";

/**
 * A partner delivery was handed over: book what it earned (and the cash its
 * rider kept), freeze the line snapshots, then pay out. Runs once per
 * delivery; a second call is a no-op.
 */
export async function settleDelivery(deliveryId: string) {
  const d = await prisma.delivery.findUnique({
    where: { id: deliveryId },
    select: {
      id: true,
      status: true,
      fee: true,
      outletId: true,
      outlet: { select: { type: true } },
      cashCollection: { select: { amount: true, mode: true } },
      items: {
        where: { cancelledAt: null },
        select: {
          id: true,
          kind: true,
          price: true,
          quantity: true,
          supplyPrice: true,
          variant: {
            select: {
              product: {
                select: {
                  categories: {
                    where: { category: { ownerOutletId: null } },
                    select: { category: { select: { commissionRate: true } } },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!d?.outletId || d.status !== DELIVERY_STATUSES.DELIVERED || d.outlet?.type !== OUTLET_TYPES.PARTNER) return;
  const outletId = d.outletId;

  // Supply prices were frozen when the delivery was offered (lib/deliveries.ts freezeSupply).
  const lines: EarningLine[] = d.items.map((i) => {
    const sp = i.supplyPrice;
    const rate = i.variant.product.categories.find((c) => c.category.commissionRate !== null)?.category.commissionRate;
    return {
      kind: i.kind,
      unitPaise: toPaise(Number(i.price)),
      quantity: i.quantity,
      supplyPaise: sp == null ? null : toPaise(Number(sp)),
      commissionPercent: rate == null ? DEFAULT_COMMISSION_PERCENT : Number(rate),
    };
  });
  const cash = d.cashCollection?.mode === "CASH";
  const result = deliveryEarning(lines, toPaise(Number(d.fee)), !cash);

  try {
    await prisma.$transaction(async (tx) => {
      await tx.outletLedgerEntry.create({
        data: { outletId, deliveryId, kind: L.EARNING, amount: result.earning, key: `${L.EARNING}:${deliveryId}` },
      });
      if (cash) {
        await tx.outletLedgerEntry.create({
          data: {
            outletId,
            deliveryId,
            kind: L.COD_CASH,
            amount: -toPaise(Number(d.cashCollection!.amount)),
            key: `${L.COD_CASH}:${deliveryId}`,
          },
        });
      }
      for (const [n, item] of d.items.entries()) {
        const line = result.lines[n];
        await tx.orderItem.update({
          where: { id: item.id },
          data: { commission: line.commission === null ? null : line.commission / 100 },
        });
      }
    });
  } catch (error) {
    if (isUniqueViolation(error)) return;
    throw error;
  }
  await payOut(outletId);
}

/** When a delivery's transfer may leave hold: 48 h for plants, 7 days for anything else in it. */
async function releaseAtFor(deliveryId: string, deliveredAt: Date) {
  const nonPlant = await prisma.orderItem.count({
    where: {
      deliveryId,
      cancelledAt: null,
      NOT: { variant: { product: { productType: { slug: "plant" } } } },
    },
  });
  const hours = nonPlant > 0 ? RETURN_WINDOW_HOURS.OTHER : RETURN_WINDOW_HOURS.PLANT;
  return new Date(deliveredAt.getTime() + hours * 60 * 60 * 1000);
}

/**
 * Send a partner's positive balance through Razorpay Route, out of the
 * payments its recent deliveries were paid with, on hold until each
 * delivery's return window closes. The TRANSFER row is written (under a lock
 * on the outlet) before Razorpay is asked, so two payouts can't both spend
 * the same balance; a refused call deletes it again and the balance waits
 * for the next run. Returns the paise sent.
 *
 * ponytail: a payment's room is what's left of it after refunds and earlier
 * transfers, whichever outlet they went to; one outlet can use up a split
 * order's payment before another is paid, and that one waits for its next
 * payment. Per-delivery room if partners share orders often.
 */
export async function payOut(outletId: string): Promise<number> {
  const outlet = await prisma.outlet.findUnique({
    where: { id: outletId },
    select: { type: true, razorpayAccountId: true },
  });
  if (outlet?.type !== OUTLET_TYPES.PARTNER || !outlet.razorpayAccountId) return 0;

  const delivered = await prisma.delivery.findMany({
    where: { outletId, status: DELIVERY_STATUSES.DELIVERED, deliveredAt: { gte: daysAgo(30) } },
    select: {
      id: true,
      orderId: true,
      deliveredAt: true,
      cashCollection: { select: { gatewayPaymentId: true, amount: true } },
      order: {
        select: {
          payments: {
            where: { razorpayPaymentId: { not: null }, status: { in: ["CAPTURED", "PARTIALLY_REFUNDED"] } },
            select: { razorpayPaymentId: true, amount: true },
          },
        },
      },
    },
    orderBy: { deliveredAt: "desc" },
  });

  let sent = 0;
  for (const d of delivered) {
    const online = d.order.payments[0];
    const source = online
      ? { id: online.razorpayPaymentId!, paise: toPaise(Number(online.amount)) }
      : d.cashCollection?.gatewayPaymentId
        ? { id: d.cashCollection.gatewayPaymentId, paise: toPaise(Number(d.cashCollection.amount)) }
        : null;
    if (!source) continue;
    const releaseAt = await releaseAtFor(d.id, d.deliveredAt!);

    const row = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Outlet" WHERE id = ${outletId} FOR UPDATE`;
      const [balance, used, refunded] = await Promise.all([
        tx.outletLedgerEntry.aggregate({ where: { outletId }, _sum: { amount: true } }),
        tx.outletLedgerEntry.aggregate({ where: { paymentId: source.id }, _sum: { amount: true } }),
        online
          ? tx.refund.aggregate({
              where: { orderId: d.orderId, status: { in: ["PENDING", "PROCESSED"] } },
              _sum: { amount: true },
            })
          : null,
      ]);
      const owed = balance._sum.amount ?? 0;
      if (owed <= 0) return "done" as const;
      const room = source.paise + (used._sum.amount ?? 0) - toPaise(Number(refunded?._sum.amount ?? 0));
      const amount = Math.min(owed, room);
      if (amount <= 0) return null;
      return tx.outletLedgerEntry.create({
        data: {
          outletId,
          deliveryId: d.id,
          kind: L.TRANSFER,
          amount: -amount,
          paymentId: source.id,
          releaseAt,
        },
      });
    });
    if (row === "done") break;
    if (!row) continue;

    const onHold = releaseAt.getTime() > Date.now();
    let transferId: string | undefined;
    try {
      const result = await razorpay.payments.transfer(source.id, {
        transfers: [
          {
            account: outlet.razorpayAccountId,
            amount: -row.amount,
            currency: "INR",
            on_hold: onHold,
            ...(onHold ? { on_hold_until: Math.floor(releaseAt.getTime() / 1000) } : {}),
            notes: { ledgerId: row.id, deliveryId: d.id },
          },
        ],
      });
      transferId = result?.items?.[0]?.id;
    } catch (error) {
      // Only a clear refusal frees the balance. A timeout or 5xx may have
      // gone through: the row stays, unsent-looking, for someone to check in
      // Razorpay (by notes.ledgerId) rather than risk paying twice.
      const status = (error as { statusCode?: number })?.statusCode;
      if (status && status >= 400 && status < 500) {
        await prisma.outletLedgerEntry.delete({ where: { id: row.id } });
      }
      console.error("[settlement] Route transfer failed", outletId, row.id, status, describe(error));
      break;
    }
    if (transferId) {
      await prisma.outletLedgerEntry.update({ where: { id: row.id }, data: { transferId } });
    } else {
      console.error("[settlement] Route transfer returned no id; check Razorpay for ledgerId", row.id);
    }
    sent += -row.amount;
  }
  return sent;
}

const describe = (error: unknown) =>
  (error as { error?: { description?: string } })?.error?.description ??
  (error instanceof Error ? error.message : String(error));

/**
 * Take money back from a partner for a delivery it got wrong (plan §8.5):
 * a RECOVERY debit, then as much as possible pulled back from its transfers
 * still on hold. Whatever can't be reversed stays on the ledger and comes
 * off its next transfer. Returns the paise reversed.
 */
export async function recoverFromOutlet(input: {
  deliveryId: string;
  amountPaise: number;
  reason: string;
  actorId: string;
}): Promise<number> {
  const d = await prisma.delivery.findUnique({
    where: { id: input.deliveryId },
    select: { outletId: true, outlet: { select: { type: true } } },
  });
  if (!d?.outletId || d.outlet?.type !== OUTLET_TYPES.PARTNER) throw new Error("Only a partner outlet's delivery can be recovered");
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) throw new Error("Enter an amount");
  const outletId = d.outletId;

  await prisma.outletLedgerEntry.create({
    data: {
      outletId,
      deliveryId: input.deliveryId,
      kind: L.RECOVERY,
      amount: -input.amountPaise,
      note: input.reason,
      createdBy: input.actorId,
    },
  });

  const onHold = await prisma.outletLedgerEntry.findMany({
    where: { outletId, kind: L.TRANSFER, transferId: { not: null }, releaseAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  let left = input.amountPaise;
  let reversed = 0;
  for (const t of onHold) {
    if (left <= 0) break;
    const back = await prisma.outletLedgerEntry.aggregate({
      where: { kind: L.REVERSAL, transferId: t.transferId },
      _sum: { amount: true },
    });
    const amount = Math.min(left, -t.amount - (back._sum.amount ?? 0));
    if (amount <= 0) continue;
    try {
      await razorpay.transfers.reverse(t.transferId!, { amount });
    } catch (error) {
      console.error("[settlement] transfer reversal failed", t.transferId, describe(error));
      continue;
    }
    await prisma.outletLedgerEntry.create({
      data: {
        outletId,
        deliveryId: input.deliveryId,
        kind: L.REVERSAL,
        amount,
        transferId: t.transferId,
        paymentId: t.paymentId,
        note: input.reason,
        createdBy: input.actorId,
      },
    });
    left -= amount;
    reversed += amount;
  }
  return reversed;
}

/** An operator's correction: cash the outlet paid back (+), a goodwill credit (+), a charge (−). */
export async function adjustOutletLedger(input: { outletId: string; amountPaise: number; note: string; actorId: string }) {
  const outlet = await prisma.outlet.findUnique({ where: { id: input.outletId }, select: { type: true } });
  if (outlet?.type !== OUTLET_TYPES.PARTNER) throw new Error("Only partner outlets have a ledger");
  if (!Number.isInteger(input.amountPaise) || input.amountPaise === 0) throw new Error("Enter an amount");
  const entry = await prisma.outletLedgerEntry.create({
    data: {
      outletId: input.outletId,
      kind: L.ADJUSTMENT,
      amount: input.amountPaise,
      note: input.note,
      createdBy: input.actorId,
    },
  });
  if (input.amountPaise > 0) await payOut(input.outletId);
  return entry;
}

/**
 * Cash a partner has owed for more than COD_DEBT_DAYS switches its cash on
 * delivery off (plan §8.4). Old debt is what it would still owe even if
 * every debit of the last COD_DEBT_DAYS were forgiven. Returns the outlets
 * switched off.
 */
export async function sweepCodDebt(): Promise<string[]> {
  const outlets = await prisma.outlet.findMany({
    where: { type: OUTLET_TYPES.PARTNER, codEnabled: true },
    select: { id: true, name: true, slug: true },
  });
  const off: string[] = [];
  for (const o of outlets) {
    const [balance, recent] = await Promise.all([
      outletBalance(o.id),
      prisma.outletLedgerEntry.aggregate({
        where: { outletId: o.id, amount: { lt: 0 }, createdAt: { gt: daysAgo(COD_DEBT_DAYS) } },
        _sum: { amount: true },
      }),
    ]);
    const oldDebt = -balance + (recent._sum.amount ?? 0);
    if (oldDebt <= 0) continue;
    const won = await prisma.outlet.updateMany({ where: { id: o.id, codEnabled: true }, data: { codEnabled: false } });
    if (won.count === 0) continue;
    off.push(o.id);
    const owners = await prisma.membership.findMany({
      where: { outletId: o.id, role: { slug: { in: ["OUTLET_OWNER", "OUTLET_MANAGER"] } } },
      select: { userId: true },
    });
    for (const userId of new Set(owners.map((m) => m.userId))) {
      await createNotification({
        userId,
        type: "SYSTEM",
        title: "Cash on delivery switched off",
        message: `You owe Peace Nursery ₹${(-balance / 100).toLocaleString("en-IN")} in collected cash. Pay it in to switch COD back on.`,
        link: `/outlet/${o.slug}/earnings`,
      });
    }
  }
  return off;
}

/** The daily money run: pay out positive balances, switch off COD for old cash debt. */
export async function runSettlements() {
  const owed = await prisma.outletLedgerEntry.groupBy({
    by: ["outletId"],
    _sum: { amount: true },
    having: { amount: { _sum: { gt: 0 } } },
  });
  let sent = 0;
  for (const o of owed) sent += await payOut(o.outletId);
  const codOff = await sweepCodDebt();
  return { paidOutlets: owed.length, sentPaise: sent, codSwitchedOff: codOff.length };
}

/**
 * Where an outlet's money stands, in paise: transferred and still on hold
 * (net of reversals), transferred and released in the last 30 days, and the
 * balance not yet transferred (negative: it owes Peace Nursery).
 */
export async function ledgerSummary(outletId: string) {
  const now = new Date();
  const [balance, transfers, reversals] = await Promise.all([
    outletBalance(outletId),
    prisma.outletLedgerEntry.findMany({
      where: { outletId, kind: L.TRANSFER, OR: [{ releaseAt: { gt: now } }, { createdAt: { gt: daysAgo(30) } }] },
      select: { amount: true, transferId: true, releaseAt: true },
    }),
    prisma.outletLedgerEntry.findMany({
      where: { outletId, kind: L.REVERSAL },
      select: { amount: true, transferId: true },
    }),
  ]);
  let onHold = 0;
  let released = 0;
  for (const t of transfers) {
    const back = reversals.filter((r) => r.transferId && r.transferId === t.transferId).reduce((s, r) => s + r.amount, 0);
    const net = -t.amount - back;
    if (t.releaseAt && t.releaseAt > now) onHold += net;
    else released += net;
  }
  return { balance, onHold, released };
}
