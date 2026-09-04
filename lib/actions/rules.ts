"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import type { PaginationParams, PaginatedResult } from "@/lib/types";
import { ADMIN_ITEMS_PER_PAGE } from "@/lib/constants";
import { requireAdmin } from "@/lib/auth-guard";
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
  await requireAdmin();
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
  await requireAdmin();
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
  const session = await requireAdmin();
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
  const session = await requireAdmin();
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
  const session = await requireAdmin();
  const actorId = session.user!.id!;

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
  const session = await requireAdmin();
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
  const session = await requireAdmin();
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
  const session = await requireAdmin();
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
  await requireAdmin();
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
  await requireAdmin();
  const [total, active, draft, paused] = await Promise.all([
    prisma.commerceRule.count(),
    prisma.commerceRule.count({ where: { status: "ACTIVE" } }),
    prisma.commerceRule.count({ where: { status: "DRAFT" } }),
    prisma.commerceRule.count({ where: { status: "PAUSED" } }),
  ]);
  return { total, active, draft, paused };
}
