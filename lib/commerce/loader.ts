import { prisma } from "@/lib/prisma";
import type { RuleType, RuleWithScopes, CommerceContext } from "./types";

/**
 * Load candidate rules from the database, pre-filtered by type, status, schedule,
 * and commerce mode. Returns rules sorted by priority DESC, specificity DESC.
 */
export async function loadCandidateRules(
  type: RuleType,
  context: CommerceContext
): Promise<RuleWithScopes[]> {
  const now = context.dateTime;

  const rules = await prisma.commerceRule.findMany({
    where: {
      type,
      status: "ACTIVE",
      OR: [
        { commerceMode: null },
        { commerceMode: "BOTH" },
        { commerceMode: context.commerceMode },
      ],
    },
    include: {
      scopes: true,
      couponCode: true,
    },
    orderBy: [{ priority: "desc" }, { specificity: "desc" }],
  });

  return rules.filter((rule) => {
    if (!isWithinSchedule(rule, now)) return false;
    if (!isWithinUsageLimit(rule)) return false;
    return true;
  }) as RuleWithScopes[];
}

function isWithinSchedule(
  rule: {
    startAt: Date | null;
    endAt: Date | null;
    daysOfWeek: string[];
    startTime: string | null;
    endTime: string | null;
    timezone: string;
  },
  now: Date
): boolean {
  if (rule.startAt && now < rule.startAt) return false;
  if (rule.endAt && now > rule.endAt) return false;

  if (rule.daysOfWeek.length > 0) {
    const dayNames = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
    const currentDay = dayNames[now.getDay()];
    if (!rule.daysOfWeek.includes(currentDay)) return false;
  }

  if (rule.startTime && rule.endTime) {
    const currentTime = now.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: rule.timezone || "Asia/Kolkata",
    });
    if (currentTime < rule.startTime || currentTime > rule.endTime) return false;
  }

  return true;
}

function isWithinUsageLimit(rule: {
  usageLimit: number | null;
  usedCount: number;
}): boolean {
  if (rule.usageLimit !== null && rule.usedCount >= rule.usageLimit) return false;
  return true;
}

/**
 * Check if a rule's scope matches the given context.
 * Rules with no scopes apply globally.
 * Exclusion scopes reject the match if any exclusion matches.
 */
export function matchesScope(
  rule: RuleWithScopes,
  context: CommerceContext,
  itemContext?: {
    productId: string;
    variantId: string;
    categoryIds: string[];
    collectionIds: string[];
  }
): boolean {
  if (rule.scopes.length === 0) return true;

  const inclusions = rule.scopes.filter((s: { isExclusion: boolean }) => !s.isExclusion);
  const exclusions = rule.scopes.filter((s: { isExclusion: boolean }) => s.isExclusion);

  if (exclusions.length > 0) {
    const excluded = exclusions.some((scope: { scopeType: string; scopeId: string }) =>
      scopeMatches(scope, context, itemContext)
    );
    if (excluded) return false;
  }

  if (inclusions.length === 0) return true;

  return inclusions.some((scope: { scopeType: string; scopeId: string }) => scopeMatches(scope, context, itemContext));
}

function scopeMatches(
  scope: { scopeType: string; scopeId: string },
  context: CommerceContext,
  itemContext?: {
    productId: string;
    variantId: string;
    categoryIds: string[];
    collectionIds: string[];
  }
): boolean {
  switch (scope.scopeType) {
    case "PRODUCT":
      if (itemContext) return itemContext.productId === scope.scopeId;
      return context.cart.items.some((i) => i.productId === scope.scopeId);

    case "VARIANT":
      if (itemContext) return itemContext.variantId === scope.scopeId;
      return context.cart.items.some((i) => i.variantId === scope.scopeId);

    case "CATEGORY":
      if (itemContext) return itemContext.categoryIds.includes(scope.scopeId);
      return context.cart.items.some((i) => i.categoryIds.includes(scope.scopeId));

    case "COLLECTION":
      if (itemContext) return itemContext.collectionIds.includes(scope.scopeId);
      return context.cart.items.some((i) => i.collectionIds.includes(scope.scopeId));

    case "SERVICE_ZONE":
      return context.location?.serviceZoneId === scope.scopeId;

    case "PINCODE":
      return context.location?.pincode === scope.scopeId;

    case "CITY":
      return context.location?.city?.toLowerCase() === scope.scopeId.toLowerCase();

    case "REGION":
      return context.location?.region?.toLowerCase() === scope.scopeId.toLowerCase();

    case "FULFILMENT_LOCATION":
      return context.location?.fulfilmentLocationId === scope.scopeId;

    default:
      return false;
  }
}
