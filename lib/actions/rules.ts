"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import type { PaginationParams, PaginatedResult } from "@/lib/types";
import {
  ADMIN_ITEMS_PER_PAGE,
  RULE_APPROVAL_STATUSES,
  isHighRiskRule,
} from "@/lib/constants";
import { requirePermission } from "@/lib/auth-guard";
import {
  calculateCheckout,
  checkoutResultToRupees,
  decimalToPaise,
} from "@/lib/commerce";
import type { CommerceContext, CartItemContext, CheckoutResult } from "@/lib/commerce";

// ─── CRUD ────────────────────────────────────

export async function getRules(
  params: PaginationParams & {
    type?: string;
    status?: string;
    commerceMode?: string;
  } = {}
) {
  await requirePermission("coupon", "read");
  const { page = 1, limit = ADMIN_ITEMS_PER_PAGE, search, type, status, commerceMode } =
    params;

  const where: Record<string, unknown> = {};
  if (type) where.type = type;
  if (status) where.status = status;
  if (commerceMode) where.commerceMode = commerceMode;
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { slug: { contains: search, mode: "insensitive" } },
      { description: { contains: search, mode: "insensitive" } },
    ];
  }

  const [data, total] = await Promise.all([
    prisma.commerceRule.findMany({
      where,
      include: {
        scopes: true,
        couponCode: true,
        _count: { select: { auditLogs: true } },
      },
      orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.commerceRule.count({ where }),
  ]);

  return {
    data,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  } satisfies PaginatedResult<(typeof data)[number]>;
}

export async function getRuleById(id: string) {
  await requirePermission("coupon", "read");
  return prisma.commerceRule.findUnique({
    where: { id },
    include: {
      scopes: true,
      couponCode: true,
      auditLogs: { orderBy: { createdAt: "desc" }, take: 20 },
    },
  });
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export async function createRule(data: {
  name: string;
  type: string;
  description?: string;
  conditions?: unknown;
  actions?: unknown;
  priority?: number;
  stackingStrategy?: string;
  commerceMode?: string;
  visibility?: string;
  maximumDiscount?: number;
  usageLimit?: number;
  perUserLimit?: number;
  startAt?: Date;
  endAt?: Date;
  daysOfWeek?: string[];
  startTime?: string;
  endTime?: string;
  scopes?: Array<{ scopeType: string; scopeId: string; isExclusion?: boolean }>;
  couponCode?: string;
}) {
  const session = await requirePermission("coupon", "create");
  const actorId = session.user!.id!;

  const { scopes, couponCode, ...ruleData } = data;

  const rule = await prisma.commerceRule.create({
    data: {
      ...ruleData,
      slug: slugify(data.name),
      conditions: (data.conditions as object) ?? {},
      actions: (data.actions as object) ?? {},
      daysOfWeek: data.daysOfWeek ?? [],
      createdBy: actorId,
      updatedBy: actorId,
      scopes: scopes
        ? { create: scopes.map((s) => ({ scopeType: s.scopeType, scopeId: s.scopeId, isExclusion: s.isExclusion ?? false })) }
        : undefined,
      couponCode: couponCode
        ? { create: { code: couponCode.toUpperCase() } }
        : undefined,
    },
    include: { scopes: true, couponCode: true },
  });

  await prisma.ruleAuditLog.create({
    data: {
      ruleId: rule.id,
      action: "CREATED",
      actor: actorId,
      newData: rule as unknown as object,
    },
  });

  revalidatePath("/admin/rules");
  return rule;
}

export async function updateRule(
  id: string,
  data: {
    name?: string;
    description?: string;
    conditions?: unknown;
    actions?: unknown;
    priority?: number;
    stackingStrategy?: string;
    commerceMode?: string;
    visibility?: string;
    maximumDiscount?: number;
    usageLimit?: number;
    perUserLimit?: number;
    startAt?: Date | null;
    endAt?: Date | null;
    daysOfWeek?: string[];
    startTime?: string | null;
    endTime?: string | null;
  }
) {
  const session = await requirePermission("coupon", "update");
  const actorId = session.user!.id!;

  const oldRule = await prisma.commerceRule.findUnique({ where: { id } });

  const rule = await prisma.commerceRule.update({
    where: { id },
    data: {
      ...data,
      conditions: data.conditions !== undefined ? (data.conditions as object) : undefined,
      actions: data.actions !== undefined ? (data.actions as object) : undefined,
      slug: data.name ? slugify(data.name) : undefined,
      updatedBy: actorId,
      version: { increment: 1 },
    },
    include: { scopes: true, couponCode: true },
  });

  await prisma.ruleAuditLog.create({
    data: {
      ruleId: id,
      action: "UPDATED",
      actor: actorId,
      oldData: oldRule as unknown as object,
      newData: rule as unknown as object,
    },
  });

  revalidatePath("/admin/rules");
  return rule;
}

export async function publishRule(id: string) {
  const session = await requirePermission("coupon", "update");
  const actorId = session.user!.id!;

  // A high-risk rule needs a second admin's approval, granted against the
  // exact action the rule now carries. Checked here, in the action that
  // actually makes a rule live — hiding the button would not stop a replayed
  // request, and this is the control that money depends on.
  const existing = await prisma.commerceRule.findUnique({
    where: { id },
    include: {
      scopes: true,
      approvals: {
        where: { status: RULE_APPROVAL_STATUSES.APPROVED },
        orderBy: { decidedAt: "desc" },
      },
    },
  });
  if (!existing) throw new Error("Rule not found");

  const highRisk = isHighRiskRule({
    actions: existing.actions,
    conditions: existing.conditions,
    maximumDiscount: existing.maximumDiscount
      ? Number(existing.maximumDiscount)
      : null,
    scopeCount: existing.scopes.length,
  });

  if (highRisk) {
    const valid = existing.approvals.find(
      (a) =>
        a.decidedBy !== null &&
        a.decidedBy !== a.requestedBy &&
        JSON.stringify(a.approvedActions) === JSON.stringify(existing.actions)
    );
    if (!valid) {
      throw new Error(
        existing.approvals.length > 0
          ? "This rule changed after it was approved — request approval again"
          : "This is a high-risk rule and needs a second admin to approve it before it can go live"
      );
    }
  }

  const rule = await prisma.commerceRule.update({
    where: { id },
    data: { status: "ACTIVE", updatedBy: actorId },
  });

  await prisma.ruleAuditLog.create({
    data: { ruleId: id, action: "PUBLISHED", actor: actorId },
  });

  revalidatePath("/admin/rules");
  return rule;
}

export async function pauseRule(id: string) {
  const session = await requirePermission("coupon", "update");
  const actorId = session.user!.id!;

  const rule = await prisma.commerceRule.update({
    where: { id },
    data: { status: "PAUSED", updatedBy: actorId },
  });

  await prisma.ruleAuditLog.create({
    data: { ruleId: id, action: "PAUSED", actor: actorId },
  });

  revalidatePath("/admin/rules");
  return rule;
}

export async function archiveRule(id: string) {
  const session = await requirePermission("coupon", "delete");
  const actorId = session.user!.id!;

  await prisma.commerceRule.update({
    where: { id },
    data: { status: "ARCHIVED", updatedBy: actorId },
  });

  await prisma.ruleAuditLog.create({
    data: { ruleId: id, action: "ARCHIVED", actor: actorId },
  });

  revalidatePath("/admin/rules");
}

export async function duplicateRule(id: string) {
  const session = await requirePermission("coupon", "create");
  const actorId = session.user!.id!;

  const original = await prisma.commerceRule.findUnique({
    where: { id },
    include: { scopes: true },
  });
  if (!original) throw new Error("Rule not found");

  const copy = await prisma.commerceRule.create({
    data: {
      name: `${original.name} (Copy)`,
      slug: `${original.slug}-copy-${Date.now()}`,
      description: original.description,
      type: original.type,
      status: "DRAFT",
      conditions: original.conditions as object,
      actions: original.actions as object,
      priority: original.priority,
      specificity: original.specificity,
      stackingStrategy: original.stackingStrategy,
      commerceMode: original.commerceMode,
      visibility: original.visibility,
      maximumDiscount: original.maximumDiscount,
      usageLimit: original.usageLimit,
      perUserLimit: original.perUserLimit,
      startAt: original.startAt,
      endAt: original.endAt,
      daysOfWeek: original.daysOfWeek,
      startTime: original.startTime,
      endTime: original.endTime,
      createdBy: actorId,
      updatedBy: actorId,
      scopes: {
        create: original.scopes.map((s) => ({
          scopeType: s.scopeType,
          scopeId: s.scopeId,
          isExclusion: s.isExclusion,
        })),
      },
    },
    include: { scopes: true },
  });

  await prisma.ruleAuditLog.create({
    data: { ruleId: copy.id, action: "CREATED", actor: actorId, newData: { duplicatedFrom: id } },
  });

  revalidatePath("/admin/rules");
  return copy;
}

// ─── Simulation ──────────────────────────────

export async function simulateCheckout(testContext: {
  commerceMode: string;
  pincode?: string;
  city?: string;
  serviceZoneId?: string;
  couponCode?: string;
  items: Array<{ variantId: string; quantity: number }>;
  isNewUser?: boolean;
}): Promise<CheckoutResult | null> {
  await requirePermission("coupon", "read");
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: testContext.items.map((i) => i.variantId) } },
    include: {
      product: {
        include: {
          categories: true,
          collectionProducts: true,
        },
      },
    },
  });

  const cartItems: CartItemContext[] = testContext.items.map((ti) => {
    const v = variants.find((v) => v.id === ti.variantId);
    if (!v) throw new Error(`Variant ${ti.variantId} not found`);
    return {
      variantId: v.id,
      productId: v.productId,
      categoryIds: v.product.categories.map((c) => c.categoryId),
      collectionIds: v.product.collectionProducts.map((cp) => cp.collectionId),
      quantity: ti.quantity,
      basePrice: decimalToPaise(v.price),
      quickPrice: v.quickPrice ? decimalToPaise(v.quickPrice) : undefined,
      weight: v.weight ? Number(v.weight) : undefined,
      sku: v.sku,
      productName: v.product.name,
      variantName: v.name,
    };
  });

  const subtotal = cartItems.reduce(
    (sum, item) => sum + item.basePrice * item.quantity,
    0
  );

  let serviceZone = null;
  if (testContext.serviceZoneId) {
    serviceZone = await prisma.serviceZone.findUnique({
      where: { id: testContext.serviceZoneId },
    });
  } else if (testContext.pincode) {
    serviceZone = await prisma.serviceZone.findFirst({
      where: { pincodes: { has: testContext.pincode }, isActive: true },
    });
  }

  const context: CommerceContext = {
    user: {
      id: "test-user",
      isNew: testContext.isNewUser ?? false,
      orderCount: testContext.isNewUser ? 0 : 5,
      isFirstOrder: testContext.isNewUser ?? false,
      segments: [],
    },
    cart: {
      items: cartItems,
      subtotal,
      totalQuantity: cartItems.reduce((sum, i) => sum + i.quantity, 0),
      commerceMode: testContext.commerceMode,
    },
    location: {
      city: testContext.city,
      pincode: testContext.pincode,
      serviceZoneId: serviceZone?.id,
      fulfilmentLocationId: serviceZone?.fulfilmentLocationId ?? undefined,
    },
    commerceMode: testContext.commerceMode,
    dateTime: new Date(),
    couponCode: testContext.couponCode,
  };

  const result = await calculateCheckout(context);
  return checkoutResultToRupees(result);
}

export async function getRuleStats() {
  await requirePermission("coupon", "read");
  const [total, active, draft, paused] = await Promise.all([
    prisma.commerceRule.count(),
    prisma.commerceRule.count({ where: { status: "ACTIVE" } }),
    prisma.commerceRule.count({ where: { status: "DRAFT" } }),
    prisma.commerceRule.count({ where: { status: "PAUSED" } }),
  ]);
  return { total, active, draft, paused };
}

// ─────────────────────────────────────────────
// TWO-PERSON APPROVAL FOR HIGH-RISK RULES
// ─────────────────────────────────────────────

/**
 * Whether this rule needs a second admin, and whether it currently has one.
 * The admin UI asks this to decide what to show; publishRule asks the same
 * question before letting a rule go live.
 */
export async function getRuleApprovalState(ruleId: string) {
  await requirePermission("coupon", "read");

  const rule = await prisma.commerceRule.findUnique({
    where: { id: ruleId },
    include: {
      scopes: true,
      approvals: { orderBy: { requestedAt: "desc" }, take: 10 },
    },
  });
  if (!rule) return null;

  const highRisk = isHighRiskRule({
    actions: rule.actions,
    conditions: rule.conditions,
    maximumDiscount: rule.maximumDiscount ? Number(rule.maximumDiscount) : null,
    scopeCount: rule.scopes.length,
  });

  const approved = rule.approvals.find(
    (a) =>
      a.status === RULE_APPROVAL_STATUSES.APPROVED &&
      // An approval only counts for the action it was granted against.
      JSON.stringify(a.approvedActions) === JSON.stringify(rule.actions)
  );
  const pending = rule.approvals.find(
    (a) => a.status === RULE_APPROVAL_STATUSES.PENDING
  );

  return {
    highRisk,
    approvals: rule.approvals,
    hasValidApproval: !!approved,
    pendingApproval: pending ?? null,
    // A stale approval — granted, then the rule was edited underneath it.
    staleApproval:
      !approved &&
      rule.approvals.some((a) => a.status === RULE_APPROVAL_STATUSES.APPROVED),
  };
}

/** Ask for a second pair of eyes. Idempotent: one PENDING request per rule. */
export async function requestRuleApproval(ruleId: string, note?: string) {
  const session = await requirePermission("coupon", "update");
  const actorId = session.user!.id!;

  const existing = await prisma.ruleApproval.findFirst({
    where: { ruleId, status: RULE_APPROVAL_STATUSES.PENDING },
  });
  if (existing) return existing;

  const approval = await prisma.ruleApproval.create({
    data: {
      ruleId,
      requestedBy: actorId,
      note: note?.trim() || null,
      status: RULE_APPROVAL_STATUSES.PENDING,
    },
  });

  await prisma.ruleAuditLog.create({
    data: { ruleId, action: "APPROVAL_REQUESTED", actor: actorId },
  });

  revalidatePath(`/admin/rules/${ruleId}`);
  return approval;
}

/**
 * Approve or reject someone else's request.
 *
 * The requester may not be the approver — that is the entire control, so it
 * is checked here rather than left to the UI to hide a button.
 */
export async function decideRuleApproval(
  approvalId: string,
  decision: "APPROVED" | "REJECTED",
  note?: string
) {
  const session = await requirePermission("coupon", "update");
  const actorId = session.user!.id!;

  const approval = await prisma.ruleApproval.findUnique({
    where: { id: approvalId },
    include: { rule: true },
  });
  if (!approval) throw new Error("Approval request not found");
  if (approval.status !== RULE_APPROVAL_STATUSES.PENDING) {
    throw new Error("This request has already been decided");
  }
  if (approval.requestedBy === actorId) {
    throw new Error(
      "A high-risk rule needs a second person — you cannot approve your own request"
    );
  }

  const updated = await prisma.ruleApproval.update({
    where: { id: approval.id },
    data: {
      status: decision,
      decidedBy: actorId,
      decidedAt: new Date(),
      note: note?.trim() || approval.note,
      // Pin the action approved, so a later edit invalidates this approval.
      approvedActions:
        decision === RULE_APPROVAL_STATUSES.APPROVED
          ? approval.rule.actions ?? undefined
          : undefined,
    },
  });

  await prisma.ruleAuditLog.create({
    data: {
      ruleId: approval.ruleId,
      action: decision === "APPROVED" ? "APPROVAL_GRANTED" : "APPROVAL_REJECTED",
      actor: actorId,
    },
  });

  revalidatePath(`/admin/rules/${approval.ruleId}`);
  return updated;
}

/**
 * Prefetch catalogue / location rows for Scope and Condition value dropdowns.
 * Guarded by coupon:read so MARKETING_MANAGER can build rules without holding
 * inventory:read / category:read.
 */
export async function getRuleFormOptions() {
  await requirePermission("coupon", "read");

  const [products, categories, collections, serviceZones, fulfilmentLocations] =
    await Promise.all([
      prisma.product.findMany({
        where: { status: { not: "ARCHIVED" } },
        select: {
          id: true,
          name: true,
          variants: {
            where: { isActive: true },
            select: { id: true, name: true, sku: true },
            orderBy: { sortOrder: "asc" },
          },
        },
        orderBy: { name: "asc" },
        take: 500,
      }),
      prisma.category.findMany({
        select: { id: true, name: true, parent: { select: { name: true } } },
        orderBy: { name: "asc" },
      }),
      prisma.collection.findMany({
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.serviceZone.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          city: true,
          region: true,
          pincodes: true,
        },
        orderBy: { name: "asc" },
      }),
      prisma.fulfilmentLocation.findMany({
        where: { isActive: true },
        select: { id: true, name: true, city: true },
        orderBy: { name: "asc" },
      }),
    ]);

  const citySet = new Set<string>();
  const regionSet = new Set<string>();
  const pincodeSet = new Set<string>();
  for (const zone of serviceZones) {
    if (zone.city) citySet.add(zone.city);
    if (zone.region) regionSet.add(zone.region);
    for (const pin of zone.pincodes) pincodeSet.add(pin);
  }
  for (const loc of fulfilmentLocations) {
    if (loc.city) citySet.add(loc.city);
  }

  return {
    products: products.map((p) => ({ value: p.id, label: p.name })),
    variants: products.flatMap((p) =>
      p.variants.map((v) => ({
        value: v.id,
        label: `${p.name} · ${v.name} (${v.sku})`,
      }))
    ),
    categories: categories.map((c) => ({
      value: c.id,
      label: c.parent ? `${c.parent.name} / ${c.name}` : c.name,
    })),
    collections: collections.map((c) => ({ value: c.id, label: c.name })),
    serviceZones: serviceZones.map((z) => ({
      value: z.id,
      label: z.city ? `${z.name} · ${z.city}` : z.name,
    })),
    fulfilmentLocations: fulfilmentLocations.map((l) => ({
      value: l.id,
      label: l.city ? `${l.name} · ${l.city}` : l.name,
    })),
    cities: [...citySet].sort().map((c) => ({ value: c, label: c })),
    regions: [...regionSet].sort().map((r) => ({ value: r, label: r })),
    pincodes: [...pincodeSet].sort().map((p) => ({ value: p, label: p })),
  };
}
