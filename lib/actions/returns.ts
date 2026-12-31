"use server";

import { publicError } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { requirePermission } from "@/lib/auth-guard";
import { ACCOUNT_ITEMS_PER_PAGE, ADMIN_ITEMS_PER_PAGE, RETURN_WINDOW_HOURS } from "@/lib/constants";
import { createNotification } from "@/lib/notify";
import { recordAudit as createAuditLog } from "@/lib/audit";
import { invalidateOrders, invalidateReturns } from "@/lib/cache/invalidate";
import { idSchema, pageSlice, parseOrThrow, safePageNumber, safeQueryString } from "@/lib/validation";
import { parseCreateReturn, resolveComplaintSchema } from "@/lib/validation/checkout";
import { issueRefund, linesValuePaise } from "@/lib/refunds";
import { replaceLines } from "@/lib/deliveries";
import { recoverFromOutlet } from "@/lib/settlement";
import { checkQuality } from "@/lib/quality";
import { toPaise } from "@/lib/commerce/money";
import { UserError } from "@/lib/user-error";

/**
 * Complaints about delivered parcels (plan §8.5, §10): the customer reports
 * within the return window with photos, the outlet that sent it sees it,
 * support decides — replace, refund, partial refund or reject — and, when
 * the outlet was at fault, a partner pays it back and takes a quality strike.
 */

const HOUR = 60 * 60 * 1000;

export async function createReturnRequest(raw: {
  orderId: string;
  deliveryId: string;
  itemIds: string[];
  type: string;
  reason: string;
  description?: string;
  images: string[];
}) {
  try {
    const session = await auth();
    if (!session?.user?.id) throw new UserError("Not authenticated");

    const parsed = parseCreateReturn(raw);
    if (!parsed.success) return { success: false as const, error: parsed.error };
    const data = parsed.data;

    const delivery = await prisma.delivery.findFirst({
      where: { id: data.deliveryId, orderId: data.orderId, order: { userId: session.user.id } },
      select: {
        status: true,
        deliveredAt: true,
        outletId: true,
        outlet: { select: { slug: true } },
        order: { select: { orderNumber: true } },
        items: {
          where: { cancelledAt: null },
          select: { id: true, variant: { select: { product: { select: { productType: { select: { slug: true } } } } } } },
        },
      },
    });
    if (!delivery) throw new UserError("Order not found");
    if (delivery.status !== "DELIVERED" || !delivery.deliveredAt) {
      throw new UserError("You can report a problem once it has been delivered");
    }
    const lines = delivery.items.filter((i) => data.itemIds.includes(i.id));
    if (lines.length !== new Set(data.itemIds).size) throw new UserError("Pick items from this delivery");

    // Live plants: 48 hours from delivery; everything else 7 days.
    for (const line of lines) {
      const plant = line.variant.product.productType?.slug === "plant";
      const closes = delivery.deliveredAt.getTime() + (plant ? RETURN_WINDOW_HOURS.PLANT : RETURN_WINDOW_HOURS.OTHER) * HOUR;
      if (Date.now() > closes) {
        throw new UserError(
          `The window to report ${plant ? "a plant" : "this"} closed ${new Date(closes).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`
        );
      }
    }
    // Locked on the delivery row so two quick submits can't both pass the checks.
    const returnRequest = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Delivery" WHERE id = ${data.deliveryId} FOR UPDATE`;
      const earlier = await tx.returnRequest.findMany({
        where: { deliveryId: data.deliveryId, OR: [{ status: "PENDING" }, { resolution: { not: "REJECT" } }] },
        select: { status: true, itemIds: true },
      });
      if (earlier.some((r) => r.status === "PENDING")) {
        throw new UserError("There's already a report open for this delivery. We'll get back to you on it.");
      }
      if (earlier.some((r) => r.itemIds.some((id) => data.itemIds.includes(id)))) {
        throw new UserError("We've already sorted a problem with one of these items");
      }
      return tx.returnRequest.create({
        data: {
          orderId: data.orderId,
          deliveryId: data.deliveryId,
          itemIds: data.itemIds,
          type: data.type,
          reason: data.reason,
          description: data.description ?? undefined,
          images: data.images,
        },
      });
    });

    // The outlet sees it on its orders page; tell whoever works them.
    if (delivery.outletId && delivery.outlet) {
      const team = await prisma.membership.findMany({
        where: {
          outletId: delivery.outletId,
          role: { rolePermissions: { some: { permission: { resource: "outlet_order", action: "read" } } } },
        },
        select: { userId: true },
      });
      for (const userId of new Set(team.map((m) => m.userId))) {
        await createNotification({
          userId,
          type: "ORDER_UPDATE",
          title: `Complaint on ${delivery.order.orderNumber}`,
          message: `${data.reason}. Peace Nursery will look at the photos and decide.`,
          link: `/outlet/${delivery.outlet.slug}/orders`,
        });
      }
    }

    invalidateReturns();
    return { success: true as const, returnRequest };
  } catch (error) {
    return { success: false as const, error: publicError(error) };
  }
}

export async function getReturnRequests(
  params: { page?: number; status?: string; orderId?: string } = {}
) {
  await requirePermission("order", "read");
  const page = safePageNumber(params.page);
  const limit = ADMIN_ITEMS_PER_PAGE;
  const status = safeQueryString(params.status, 40) || undefined;
  const orderId = params.orderId ? parseOrThrow(idSchema, params.orderId) : undefined;

  const where: Record<string, unknown> = {};
  if (status) where.status = status;
  if (orderId) where.orderId = orderId;

  const [data, total] = await Promise.all([
    prisma.returnRequest.findMany({
      where,
      include: {
        order: {
          include: {
            user: { select: { id: true, name: true, email: true } },
            items: true,
          },
        },
        delivery: { select: { outlet: { select: { id: true, name: true, type: true } } } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.returnRequest.count({ where }),
  ]);

  return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
}

/** The signed-in customer's complaints, newest first. `page` given: that page only (ACCOUNT_ITEMS_PER_PAGE). */
export async function getUserReturnRequests(page?: number) {
  const session = await auth();
  if (!session?.user?.id) return [];
  const slice = page === undefined ? undefined : pageSlice(page, ACCOUNT_ITEMS_PER_PAGE);

  return prisma.returnRequest.findMany({
    where: { order: { userId: session.user.id } },
    include: { order: { select: { orderNumber: true, total: true, createdAt: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: slice?.skip,
    take: slice?.take,
  });
}

const DECIDED_STATUS = { REPLACE: "APPROVED", REFUND: "COMPLETED", PARTIAL: "COMPLETED", REJECT: "REJECTED" } as const;

/**
 * Support's decision on a complaint. Claimed with a conditional update so
 * two agents can't both refund it. REFUND gives back what the lines were
 * worth; PARTIAL the amount given (up to that); REPLACE sends them again,
 * free. When the outlet was at fault, a partner is charged (by default what
 * the customer got back, or the lines' value for a replacement) and its
 * quality score is checked.
 */
export async function resolveComplaint(input: {
  id: string;
  resolution: string;
  amount?: number;
  outletAtFault: boolean;
  recover?: number;
  notes: string;
}) {
  const session = await requirePermission("order", "refund");
  const data = parseOrThrow(resolveComplaintSchema, input);

  const c = await prisma.returnRequest.findUnique({
    where: { id: data.id },
    include: {
      order: { select: { id: true, userId: true, total: true, deliveryFee: true, items: { select: { id: true, total: true, outletDiscount: true, shopCouponDiscount: true } } } },
      delivery: { select: { id: true, outletId: true, outlet: { select: { type: true } } } },
    },
  });
  if (!c) throw new UserError("Complaint not found");
  if (c.status !== "PENDING") throw new UserError("This one has already been decided");
  if (data.resolution !== "REJECT" && (!c.delivery || c.itemIds.length === 0)) {
    throw new UserError("This request predates delivery-level complaints: settle it by hand and reject it here");
  }

  // Lines are compensated once: a complaint that predates the creation check
  // (or slipped past it) can still only be rejected.
  if (data.resolution !== "REJECT") {
    const upheld = await prisma.returnRequest.count({
      where: { id: { not: c.id }, deliveryId: c.deliveryId, resolution: { not: "REJECT" }, itemIds: { hasSome: c.itemIds } },
    });
    if (upheld > 0) throw new UserError("These items were already replaced or refunded on an earlier complaint: reject this one");
  }

  const value = c.delivery ? linesValuePaise(c.order, c.order.items, c.itemIds) : 0;
  let refundPaise = 0;
  if (data.resolution === "REFUND") refundPaise = value;
  if (data.resolution === "PARTIAL") {
    refundPaise = toPaise(data.amount ?? 0);
    if (refundPaise <= 0 || refundPaise > value) {
      throw new UserError(`A partial refund is between ₹1 and ₹${(value / 100).toLocaleString("en-IN")}`);
    }
  }
  const atFault = data.outletAtFault && data.resolution !== "REJECT";

  const won = await prisma.returnRequest.updateMany({
    where: { id: c.id, status: "PENDING" },
    data: {
      status: DECIDED_STATUS[data.resolution],
      resolution: data.resolution,
      outletAtFault: atFault,
      adminNotes: data.notes,
      resolvedBy: session.user!.id!,
      resolvedAt: new Date(),
    },
  });
  if (won.count === 0) throw new UserError("Someone else just decided this one");

  const reason = `Complaint: ${c.reason}`;
  let refunded = 0;
  let replacementDeliveryId: string | null = null;
  if (refundPaise > 0) {
    const refund = await issueRefund({ orderId: c.orderId, deliveryId: c.deliveryId!, amountPaise: refundPaise, reason });
    refunded = refund && refund.status !== "FAILED" ? toPaise(Number(refund.amount)) : refundPaise;
  }
  if (data.resolution === "REPLACE") replacementDeliveryId = await replaceLines(c.orderId, c.itemIds);

  let recovered = 0;
  if (atFault && c.delivery?.outletId && c.delivery.outlet?.type === "PARTNER") {
    // Never more than the lines complained about were worth.
    const recoverPaise = Math.min(value, data.recover !== undefined ? toPaise(data.recover) : data.resolution === "REPLACE" ? value : refunded);
    if (recoverPaise > 0) {
      await recoverFromOutlet({ deliveryId: c.delivery.id, amountPaise: recoverPaise, reason, actorId: session.user!.id! });
      recovered = recoverPaise;
    }
  }
  await prisma.returnRequest.update({
    where: { id: c.id },
    data: {
      refundAmount: refundPaise > 0 ? refundPaise / 100 : null,
      recoveredAmount: recovered > 0 ? recovered / 100 : null,
      replacementDeliveryId,
    },
  });
  if (atFault && c.delivery?.outletId) await checkQuality(c.delivery.outletId);

  const message = {
    REPLACE: "We're sending a replacement, free. Track it on your order.",
    REFUND: `₹${(refundPaise / 100).toLocaleString("en-IN")} is on its way back to you.`,
    PARTIAL: `₹${(refundPaise / 100).toLocaleString("en-IN")} is on its way back to you.`,
    REJECT: "We looked at it and can't replace or refund this one.",
  }[data.resolution];
  await createNotification({
    userId: c.order.userId,
    type: "RETURN_UPDATE",
    title: data.resolution === "REJECT" ? "About the problem you reported" : "We've sorted the problem you reported",
    message: `${message} ${data.notes}`.slice(0, 500),
    link: `/account/orders/${c.orderId}`,
  });

  // Money leaving the business on someone's say-so: who, when and why.
  await createAuditLog({
    action: "COMPLAINT_RESOLVED",
    resource: "return",
    resourceId: c.id,
    newData: {
      orderId: c.orderId,
      resolution: data.resolution,
      refundPaise,
      recovered,
      outletAtFault: atFault,
      notes: data.notes,
    },
  });

  invalidateReturns();
  invalidateOrders(c.orderId);
  return { refundPaise, recovered, replacementDeliveryId };
}
