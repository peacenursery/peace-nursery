import "server-only";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { toPaise } from "@/lib/commerce/money";
import { notifyOutletTeam, notifyStaff } from "@/lib/notify";
import { daysAgo } from "@/lib/outlet-products";
import { categoryRatesOf, commissionPaise, resolveTerms, termsFromJson, type CommissionTerms } from "@/lib/commission";
import {
  CASH_HANDOVER_ALERT_DAYS,
  COD_DEBT_DAYS,
  DELIVERY_STATUSES,
  GATEWAY_FEE_RATE,
  GST_ON_COMMISSION_RATE,
  LEDGER_KINDS as L,
  MIN_WITHDRAWAL_RUPEES,
  OUTLET_TYPES,
  PRODUCT_KINDS,
  RETURN_WINDOW_HOURS,
  TCS_RATE,
  TDS_RATE,
  WITHDRAWAL_METHODS,
  WITHDRAWAL_STATUSES as W,
} from "@/lib/constants";
import { UserError } from "@/lib/user-error";

/**
 * Money between Peace Nursery and its partner outlets: each partner's wallet.
 * Own outlets never appear here: their money is Peace Nursery's.
 *
 * Every online payment lands in Peace Nursery's Cashfree account; cash on
 * delivery stays with the outlet's rider. The ledger (OutletLedgerEntry) is
 * the wallet: signed paise, + Peace Nursery owes the outlet, − the outlet
 * owes Peace Nursery. A delivered order books itemised lines — sale, supply,
 * fee, commission, its GST, TCS, TDS, gateway fee, coupons, cash kept — so
 * the outlet can see why its balance moved. Those lines become withdrawable
 * when the return window closes (`releaseAt`).
 *
 * The outlet asks to be paid (WithdrawalRequest); finance pays it offline —
 * cash, bank transfer or UPI, never a gateway — and records how, which writes
 * the WITHDRAWAL debit. Before 18 Nov 2026 partners were paid through
 * Razorpay Route; those rows (EARNING, TRANSFER, REVERSAL) still count.
 */

export type EarningLine = {
  kind: string;
  unitPaise: number;
  quantity: number;
  /** Per unit, for a platform line on the supply-price model. */
  supplyPaise: number | null;
  /** Commission terms (lib/commission.ts); null = a supply-price platform line. */
  terms: CommissionTerms | null;
  /** The outlet's own coupon on this line (it funds it). */
  shopDiscountPaise?: number;
  /** Peace Nursery's coupon and points on this line (Peace Nursery funds it). */
  platformDiscountPaise?: number;
};

export type StatementLine = { kind: string; amount: number };

/**
 * One delivery's statement lines, in paise:
 *
 *   + your products sold (price × qty, before coupons)
 *   − your coupon on them
 *   − commission, GST on it, TCS and TDS — on what the customer paid for them
 *   + Peace Nursery products supplied (supply price × qty)
 *   + the delivery fee
 *   − gateway fee on what the customer paid for your share (online only)
 *
 * Peace Nursery's own coupon and points never reduce it: they show as a ₹0
 * PLATFORM_DISCOUNT line for the record, and no gateway fee is charged on
 * them, since they were never collected. `earning` is the sum.
 */
export function deliveryEarning(lines: EarningLine[], feePaise: number, online: boolean) {
  const total: Record<string, number> = {};
  const add = (kind: string, amount: number) => (total[kind] = (total[kind] ?? 0) + amount);
  let gatewayBase = feePaise;

  const perLine = lines.map((l) => {
    // An outlet's own product, or a platform product sold on commission: the
    // outlet sells it and Peace Nursery takes its cut. Otherwise Peace Nursery
    // sold it and pays the outlet the supply price.
    if (l.terms) {
      const value = l.unitPaise * l.quantity;
      const shop = Math.min(value, Math.max(0, l.shopDiscountPaise ?? 0));
      const paid = value - shop;
      const commission = commissionPaise(l.terms, paid, l.quantity);
      add(L.SALE, value);
      add(L.SHOP_COUPON, -shop);
      add(L.COMMISSION, -commission);
      // GST on commission, TCS and the gateway fee each have a per-product
      // switch (frozen in the terms); off, the line isn't charged.
      add(L.COMMISSION_GST, l.terms.noGst ? 0 : -Math.round(commission * GST_ON_COMMISSION_RATE));
      add(L.TCS, l.terms.noTcs ? 0 : -Math.round(paid * TCS_RATE));
      add(L.TDS, -Math.round(paid * TDS_RATE));
      add(L.PLATFORM_DISCOUNT, 0);
      // The gateway only charged on what the customer actually paid: Peace
      // Nursery's coupon and points were never collected, so no fee on them.
      const platform = Math.min(paid, Math.max(0, l.platformDiscountPaise ?? 0));
      if (!l.terms.noGateway) gatewayBase += paid - platform;
      return { commission, supplyPaise: null, platformDiscount: platform };
    }
    add(L.SUPPLY, (l.supplyPaise ?? 0) * l.quantity);
    // The outlet's own coupon on a platform line it supplied (its coupons
    // cover what it sells): it funds that too.
    const shop = Math.min((l.supplyPaise ?? 0) * l.quantity, Math.max(0, l.shopDiscountPaise ?? 0));
    add(L.SHOP_COUPON, -shop);
    return { commission: null, supplyPaise: l.supplyPaise, platformDiscount: 0 };
  });
  add(L.DELIVERY_FEE, feePaise);
  const gateway = online ? Math.round(gatewayBase * GATEWAY_FEE_RATE) : 0;
  add(L.GATEWAY_FEE, -gateway);

  const statement: StatementLine[] = Object.entries(total).map(([kind, amount]) => ({ kind, amount }));
  const earning = statement.reduce((sum, s) => sum + s.amount, 0);
  const platformDiscount = perLine.reduce((sum, l) => sum + l.platformDiscount, 0);
  return { earning, gateway, statement, platformDiscount, lines: perLine };
}

/** An outlet's balance in paise: positive, Peace Nursery owes it. */
export async function outletBalance(outletId: string): Promise<number> {
  const sum = await prisma.outletLedgerEntry.aggregate({ where: { outletId }, _sum: { amount: true } });
  return sum._sum.amount ?? 0;
}

const isUniqueViolation = (error: unknown) => (error as { code?: string })?.code === "P2002";
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/**
 * Spread an order-level discount over its lines in proportion to their value,
 * the rounding remainder on the largest line. Returns paise per item id.
 */
function prorate(discountPaise: number, items: Array<{ id: string; totalPaise: number }>): Map<string, number> {
  const out = new Map<string, number>();
  const base = items.reduce((s, i) => s + i.totalPaise, 0);
  if (discountPaise <= 0 || base <= 0) return out;
  let given = 0;
  for (const i of items) {
    const share = Math.floor((discountPaise * i.totalPaise) / base);
    out.set(i.id, share);
    given += share;
  }
  const largest = items.reduce((a, b) => (b.totalPaise > a.totalPaise ? b : a));
  out.set(largest.id, (out.get(largest.id) ?? 0) + Math.min(discountPaise, base) - given);
  return out;
}

/**
 * A partner delivery was handed over: book its statement lines (and the cash
 * its rider kept) and freeze the commission on each line. Runs once per
 * delivery — every line is keyed `<KIND>:<deliveryId>` — so a second call is
 * a no-op.
 */
export async function settleDelivery(deliveryId: string) {
  const d = await prisma.delivery.findUnique({
    where: { id: deliveryId },
    select: {
      id: true,
      status: true,
      fee: true,
      outletId: true,
      deliveredAt: true,
      outlet: { select: { type: true } },
      cashCollection: { select: { amount: true, mode: true } },
      order: {
        select: {
          orderNumber: true,
          couponCode: true,
          shopCouponCodes: true,
          couponDiscount: true,
          pointsDiscount: true,
          items: { where: { cancelledAt: null }, select: { id: true, total: true, outletDiscount: true } },
        },
      },
      items: {
        where: { cancelledAt: null },
        select: {
          id: true,
          kind: true,
          price: true,
          quantity: true,
          supplyPrice: true,
          outletDiscount: true,
          commissionTerms: true,
          variant: {
            select: {
              product: {
                select: {
                  kind: true,
                  categories: {
                    where: { category: { ownerOutletId: null } },
                    select: { category: { select: { commissionRate: true, parent: { select: { commissionRate: true } } } } },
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

  // What Peace Nursery's coupon and points took off the order, spread over
  // its lines. The outlet's own coupon is already on its lines (outletDiscount)
  // and is part of couponDiscount, so it comes off first.
  const orderShopDiscount = d.order.items.reduce((s, i) => s + toPaise(Number(i.outletDiscount)), 0);
  const platformCoupon = Math.max(0, toPaise(Number(d.order.couponDiscount)) - orderShopDiscount);
  const points = toPaise(Number(d.order.pointsDiscount));
  const platformDiscount = platformCoupon + points;
  const platformShare = prorate(
    platformDiscount,
    d.order.items.map((i) => ({ id: i.id, totalPaise: toPaise(Number(i.total)) }))
  );

  // Supply prices were frozen when the delivery was offered (lib/deliveries.ts freezeSupply).
  const lines: EarningLine[] = d.items.map((i) => {
    const sp = i.supplyPrice;
    // The terms frozen with the order; a line from before per-product
    // commission resolves them now, as settlement always did (an outlet
    // product by its category, a platform line by supply price).
    const terms =
      termsFromJson(i.commissionTerms) ??
      (i.kind === PRODUCT_KINDS.OUTLET
        ? resolveTerms({ kind: PRODUCT_KINDS.OUTLET }, categoryRatesOf(i.variant.product.categories))
        : null);
    return {
      kind: i.kind,
      unitPaise: toPaise(Number(i.price)),
      quantity: i.quantity,
      supplyPaise: sp == null ? null : toPaise(Number(sp)),
      terms,
      shopDiscountPaise: toPaise(Number(i.outletDiscount)),
      platformDiscountPaise: platformShare.get(i.id) ?? 0,
    };
  });
  const cash = d.cashCollection?.mode === "CASH";
  const result = deliveryEarning(lines, toPaise(Number(d.fee)), !cash);
  const releaseAt = await releaseAtFor(d.id, d.deliveredAt ?? new Date());

  const notes: Record<string, string> = {
    SHOP_COUPON: d.order.shopCouponCodes.length ? `Coupon ${d.order.shopCouponCodes.join(", ")}` : "Your coupon",
    PLATFORM_DISCOUNT: [
      platformCoupon > 0 && d.order.couponCode && !d.order.shopCouponCodes.includes(d.order.couponCode)
        ? `Coupon ${d.order.couponCode}`
        : platformCoupon > 0
          ? "Peace Nursery's coupon"
          : null,
      points > 0 ? "Peace Points" : null,
    ]
      .filter(Boolean)
      .join(" + ")
      .concat(` · customer saved ${rupees(result.platformDiscount)} on your products, paid by Peace Nursery`),
  };
  const rows = result.statement.filter((s) =>
    s.kind === L.PLATFORM_DISCOUNT ? result.platformDiscount > 0 : s.amount !== 0
  );

  try {
    await prisma.$transaction(async (tx) => {
      for (const s of rows) {
        await tx.outletLedgerEntry.create({
          data: {
            outletId,
            deliveryId,
            kind: s.kind,
            amount: s.amount,
            note: notes[s.kind] ?? null,
            key: `${s.kind}:${deliveryId}`,
            releaseAt,
          },
        });
      }
      if (cash) {
        await tx.outletLedgerEntry.create({
          data: {
            outletId,
            deliveryId,
            kind: L.COD_CASH,
            amount: -toPaise(Number(d.cashCollection!.amount)),
            key: `${L.COD_CASH}:${deliveryId}`,
            releaseAt,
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
}

/** When a delivery's lines may be withdrawn: 48 h for plants, 7 days for anything else in it. */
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
 * Take money back from a partner for a delivery it got wrong: a RECOVERY
 * debit on its wallet, available straight away. Returns 0 (nothing is pulled
 * back through a gateway any more; kept for callers that report it).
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
  if (!d?.outletId || d.outlet?.type !== OUTLET_TYPES.PARTNER) throw new UserError("Only a partner outlet's delivery can be recovered");
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) throw new UserError("Enter an amount");

  await prisma.outletLedgerEntry.create({
    data: {
      outletId: d.outletId,
      deliveryId: input.deliveryId,
      kind: L.RECOVERY,
      amount: -input.amountPaise,
      note: input.reason,
      createdBy: input.actorId,
    },
  });
  return 0;
}

/** An operator's correction: cash the outlet paid back (+), a goodwill credit (+), a charge (−). */
export async function adjustOutletLedger(input: { outletId: string; amountPaise: number; note: string; actorId: string }) {
  const outlet = await prisma.outlet.findUnique({ where: { id: input.outletId }, select: { type: true } });
  if (outlet?.type !== OUTLET_TYPES.PARTNER) throw new UserError("Only partner outlets have a wallet");
  if (!Number.isInteger(input.amountPaise) || input.amountPaise === 0) throw new UserError("Enter an amount");
  return prisma.outletLedgerEntry.create({
    data: {
      outletId: input.outletId,
      kind: L.ADJUSTMENT,
      amount: input.amountPaise,
      note: input.note,
      createdBy: input.actorId,
    },
  });
}

// ─── Wallet ──────────────────────────────────

/**
 * Where an outlet's wallet stands, in paise:
 * - `balance`: everything (negative: it owes Peace Nursery)
 * - `pending`: lines still inside their return window
 * - `available`: the rest
 * - `requested`: held by an open withdrawal request
 * - `withdrawable`: what it can ask for now
 */
export async function walletSummary(outletId: string, db: Pick<typeof prisma, "outletLedgerEntry" | "withdrawalRequest"> = prisma) {
  const now = new Date();
  const [all, pending, open] = await Promise.all([
    db.outletLedgerEntry.aggregate({ where: { outletId }, _sum: { amount: true } }),
    db.outletLedgerEntry.aggregate({ where: { outletId, releaseAt: { gt: now } }, _sum: { amount: true } }),
    db.withdrawalRequest.aggregate({ where: { outletId, status: W.REQUESTED }, _sum: { amount: true } }),
  ]);
  const balance = all._sum.amount ?? 0;
  const pendingPaise = pending._sum.amount ?? 0;
  const available = balance - pendingPaise;
  const requested = open._sum.amount ?? 0;
  return {
    balance,
    pending: pendingPaise,
    available,
    requested,
    withdrawable: Math.max(0, available - requested),
  };
}

/**
 * One page of the ledger, newest first, as statement groups: one per
 * delivered order (all its lines), withdrawals and adjustments on their own.
 * Paged by group in SQL, so an order's lines never split across pages.
 * No `outletId`: every partner (the admin ledger).
 */
export async function ledgerPage(opts: {
  outletId?: string;
  skip: number;
  take: number;
  /** Newest first unless asked; "amount" orders by each row's net. */
  order?: { key: "date" | "amount"; dir: "asc" | "desc" };
}) {
  const outletId = opts.outletId ?? null;
  // Whitelisted fragments only: never a caller's string in the ORDER BY.
  const by = opts.order?.key === "amount" ? Prisma.sql`SUM(amount)` : Prisma.sql`MAX("createdAt")`;
  const dir = opts.order?.dir === "asc" ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  // The group key: the delivery for an order's lines, the line itself otherwise.
  const [keys, counted] = await Promise.all([
    prisma.$queryRaw<{ k: string }[]>`
      SELECT CASE WHEN "deliveryId" IS NOT NULL AND kind NOT IN ('WITHDRAWAL', 'ADJUSTMENT') THEN "deliveryId" ELSE id END AS k
      FROM "OutletLedgerEntry"
      WHERE (${outletId}::text IS NULL OR "outletId" = ${outletId})
      GROUP BY 1
      ORDER BY ${by} ${dir}, 1
      LIMIT ${opts.take} OFFSET ${opts.skip}
    `,
    prisma.$queryRaw<[{ count: bigint }]>`
      SELECT COUNT(DISTINCT CASE WHEN "deliveryId" IS NOT NULL AND kind NOT IN ('WITHDRAWAL', 'ADJUSTMENT') THEN "deliveryId" ELSE id END) AS count
      FROM "OutletLedgerEntry"
      WHERE (${outletId}::text IS NULL OR "outletId" = ${outletId})
    `,
  ]);
  const ids = keys.map((r) => r.k);
  const entries = ids.length
    ? await prisma.outletLedgerEntry.findMany({
        where: {
          ...(opts.outletId ? { outletId: opts.outletId } : {}),
          OR: [{ id: { in: ids } }, { deliveryId: { in: ids }, kind: { notIn: [L.WITHDRAWAL, L.ADJUSTMENT] } }],
        },
        include: { outlet: { select: { name: true } }, delivery: { select: { order: { select: { id: true, orderNumber: true } } } } },
        orderBy: { createdAt: "desc" },
      })
    : [];

  type Entry = (typeof entries)[number];
  const groups = new Map(ids.map((k) => [k, { key: k, orderNumber: null as string | null, entries: [] as Entry[] }]));
  for (const e of entries) {
    const g = groups.get(e.deliveryId && e.kind !== L.WITHDRAWAL && e.kind !== L.ADJUSTMENT ? e.deliveryId : e.id);
    if (!g) continue;
    if (g.key === e.deliveryId) g.orderNumber = e.delivery?.order.orderNumber ?? null;
    g.entries.push(e);
  }
  return { groups: [...groups.values()], total: Number(counted[0]?.count ?? 0) };
}

/** The outlet's owner and managers: the roles that see its earnings. */
async function notifyOutletLeads(outletId: string, title: string, message: string) {
  const outlet = await prisma.outlet.findUnique({ where: { id: outletId }, select: { slug: true } });
  const link = `/outlet/${outlet?.slug}/earnings`;
  await notifyOutletTeam(outletId, "outlet_earnings:read", {
    type: "WITHDRAWAL",
    title,
    message,
    link,
    actions: [{ label: "View earnings", href: link }],
  });
}

/**
 * The outlet asks to be paid. Under a lock on the outlet, so two requests
 * can't both spend the same balance: at least MIN_WITHDRAWAL_RUPEES, no more
 * than is withdrawable, one open request at a time. The payout details given
 * become the outlet's default for next time.
 */
export async function requestWithdrawal(input: {
  outletId: string;
  amountPaise: number;
  payoutDetails: string;
  note?: string | null;
  actorId: string;
}) {
  if (!Number.isInteger(input.amountPaise) || input.amountPaise < MIN_WITHDRAWAL_RUPEES * 100) {
    throw new UserError(`Ask for at least ₹${MIN_WITHDRAWAL_RUPEES}`);
  }
  const request = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Outlet" WHERE id = ${input.outletId} FOR UPDATE`;
    const outlet = await tx.outlet.findUnique({ where: { id: input.outletId }, select: { type: true } });
    if (outlet?.type !== OUTLET_TYPES.PARTNER) throw new UserError("Only partner outlets have a wallet");
    const open = await tx.withdrawalRequest.count({ where: { outletId: input.outletId, status: W.REQUESTED } });
    if (open > 0) throw new UserError("You already have a request waiting. Cancel it first to ask for a different amount.");
    const wallet = await walletSummary(input.outletId, tx);
    if (input.amountPaise > wallet.withdrawable) {
      throw new UserError(`You can withdraw up to ${rupees(wallet.withdrawable)} right now`);
    }
    await tx.outlet.update({ where: { id: input.outletId }, data: { payoutDetails: input.payoutDetails } });
    return tx.withdrawalRequest.create({
      data: {
        outletId: input.outletId,
        amount: input.amountPaise,
        payoutDetails: input.payoutDetails,
        note: input.note || null,
        requestedBy: input.actorId,
      },
    });
  });
  const outlet = await prisma.outlet.findUnique({ where: { id: input.outletId }, select: { name: true } });
  await notifyStaff(
    "finance:update",
    {
      type: "WITHDRAWAL",
      title: `${outlet?.name ?? "An outlet"} asked for ${rupees(input.amountPaise)}`,
      // Payout details stay on the finance page, off lock-screen pushes.
      message: "Pay it by cash, bank transfer or UPI, then record how it went.",
      link: "/admin/finance",
      actions: [{ label: "Review & pay", href: "/admin/finance" }],
    },
    input.actorId
  );
  return request;
}

/** The outlet withdraws its own open request. */
export async function cancelWithdrawal(input: { outletId: string; requestId: string; actorId: string }) {
  const won = await prisma.withdrawalRequest.updateMany({
    where: { id: input.requestId, outletId: input.outletId, status: W.REQUESTED },
    data: { status: W.CANCELLED, decidedBy: input.actorId, decidedAt: new Date() },
  });
  if (won.count === 0) throw new UserError("That request isn't open any more");
}

/**
 * Finance paid it, offline: cash handed over, a bank transfer or a UPI
 * payment. Marks the request PAID and writes the WITHDRAWAL debit — once,
 * keyed by the request — with how it was paid and the reference.
 */
export async function markWithdrawalPaid(input: {
  requestId: string;
  method: keyof typeof WITHDRAWAL_METHODS;
  reference: string;
  note?: string | null;
  actorId: string;
}) {
  if (!(input.method in WITHDRAWAL_METHODS)) throw new UserError("Choose how it was paid");
  const paid = await prisma.$transaction(async (tx) => {
    const req = await tx.withdrawalRequest.findUnique({ where: { id: input.requestId } });
    if (!req) throw new UserError("Request not found");
    const won = await tx.withdrawalRequest.updateMany({
      where: { id: req.id, status: W.REQUESTED },
      data: {
        status: W.PAID,
        decidedBy: input.actorId,
        decidedAt: new Date(),
        method: input.method,
        reference: input.reference,
        adminNote: input.note || null,
      },
    });
    if (won.count === 0) throw new UserError("That request isn't open any more");
    await tx.outletLedgerEntry.create({
      data: {
        outletId: req.outletId,
        kind: L.WITHDRAWAL,
        amount: -req.amount,
        note: `${WITHDRAWAL_METHODS[input.method]} · ref ${input.reference}${input.note ? ` · ${input.note}` : ""}`,
        key: `${L.WITHDRAWAL}:${req.id}`,
        createdBy: input.actorId,
      },
    });
    return req;
  });
  await notifyOutletLeads(
    paid.outletId,
    `${rupees(paid.amount)} paid to you`,
    `Peace Nursery paid your withdrawal by ${WITHDRAWAL_METHODS[input.method].toLowerCase()} (ref ${input.reference}).`
  );
  return paid;
}

/** Finance won't pay it, and says why. The amount is free to ask for again. */
export async function rejectWithdrawal(input: { requestId: string; reason: string; actorId: string }) {
  const req = await prisma.withdrawalRequest.findUnique({ where: { id: input.requestId } });
  if (!req) throw new UserError("Request not found");
  const won = await prisma.withdrawalRequest.updateMany({
    where: { id: req.id, status: W.REQUESTED },
    data: { status: W.REJECTED, decidedBy: input.actorId, decidedAt: new Date(), adminNote: input.reason },
  });
  if (won.count === 0) throw new UserError("That request isn't open any more");
  await notifyOutletLeads(req.outletId, "Withdrawal not paid", `${rupees(req.amount)}: ${input.reason}`);
  return req;
}

/**
 * Cash a partner has owed for more than COD_DEBT_DAYS switches its cash on
 * delivery off. Old debt is what it would still owe even if every debit of
 * the last COD_DEBT_DAYS were forgiven. Returns the outlets switched off.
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
    await notifyOutletLeads(
      o.id,
      "Cash on delivery switched off",
      `You owe Peace Nursery ${rupees(-balance)} in collected cash. Pay it in to switch COD back on.`
    );
  }
  return off;
}

/**
 * Cash a rider of one of Peace Nursery's own outlets collected more than
 * CASH_HANDOVER_ALERT_DAYS ago and still hasn't handed in (partners' cash is
 * their wallet's business, sweepCodDebt). Finance hears once per collection:
 * each is stamped alertedAt as it's reported. Returns how many were new.
 */
export async function sweepHeldCash(): Promise<number> {
  const held = await prisma.cashCollection.findMany({
    where: {
      mode: "CASH",
      depositedAt: null,
      alertedAt: null,
      createdAt: { lt: daysAgo(CASH_HANDOVER_ALERT_DAYS) },
      outlet: { type: { not: OUTLET_TYPES.PARTNER } },
    },
    select: { id: true, amount: true, outlet: { select: { name: true } }, rider: { select: { name: true } } },
  });
  if (held.length === 0) return 0;
  // Stamp first: a second run racing this one finds nothing to report.
  const won = await prisma.cashCollection.updateMany({
    where: { id: { in: held.map((c) => c.id) }, alertedAt: null },
    data: { alertedAt: new Date() },
  });
  if (won.count === 0) return 0;
  const total = held.reduce((sum, c) => sum + toPaise(Number(c.amount)), 0);
  const who = [...new Set(held.map((c) => `${c.rider.name ?? "A rider"} (${c.outlet.name})`))].slice(0, 3).join(", ");
  await notifyStaff("finance:update", {
    type: "DELIVERY",
    title: `${rupees(total)} in cash not handed in for ${CASH_HANDOVER_ALERT_DAYS}+ days`,
    message: `${held.length} collection${held.length === 1 ? "" : "s"} still with ${who}${held.length > 3 ? " and others" : ""}.`,
    link: "/admin/riders",
    actions: [{ label: "See riders' cash", href: "/admin/riders" }],
  });
  return held.length;
}

/** The daily money run: switch off COD for old cash debt, flag cash held too long. Payouts are on request now. */
export async function runSettlements() {
  const codOff = await sweepCodDebt();
  const cashHeld = await sweepHeldCash();
  return { codSwitchedOff: codOff.length, cashHeldAlerts: cashHeld };
}
