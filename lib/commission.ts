import { z } from "zod";
import { DEFAULT_COMMISSION_PERCENT, MAX_COMMISSION_PERCENT, PRODUCT_KINDS } from "@/lib/constants";

/**
 * What Peace Nursery takes when a PARTNER outlet sells a line, per unit:
 *
 *   clamp(percent% × what the customer paid + flat, min, max)
 *
 * Money in paise. Frozen on OrderItem.commissionTerms when the order is
 * placed, so a later change to the product's terms never reprices an order
 * already taken. `source` says where the terms came from, for the statement.
 */
export type CommissionTerms = {
  percent: number;
  flatPaise?: number;
  minPaise?: number;
  maxPaise?: number;
  source: "PRODUCT" | "CATEGORY" | "DEFAULT";
  /** Charges the admin switched off for this product (absent = charged). */
  noGst?: true;
  noTcs?: true;
  noGateway?: true;
};

/** What a partner is charged on top of the commission, per product. */
export type ProductCharges = { gst: boolean; tcs: boolean; gateway: boolean };

type Dec = { toString(): string } | number | null | undefined;
const num = (v: Dec) => (v == null ? null : Number(v));
const paise = (v: Dec) => (v == null ? undefined : Math.round(Number(v) * 100));

export type CommissionProduct = {
  kind: string;
  commissionPercent?: Dec;
  commissionFlat?: Dec;
  commissionMin?: Dec;
  commissionMax?: Dec;
  chargeCommissionGst?: boolean;
  chargeTcs?: boolean;
  chargeGatewayFee?: boolean;
};

/** Only the switched-off charges, so a snapshot with all of them on is unchanged. */
function chargeFlags(p: CommissionProduct): Pick<CommissionTerms, "noGst" | "noTcs" | "noGateway"> {
  return {
    ...(p.chargeCommissionGst === false ? { noGst: true as const } : {}),
    ...(p.chargeTcs === false ? { noTcs: true as const } : {}),
    ...(p.chargeGatewayFee === false ? { noGateway: true as const } : {}),
  };
}

/**
 * The terms a line sells under:
 *   1. the product's own approved terms;
 *   2. a platform product without them keeps the supply-price model (null);
 *   3. an outlet product falls back to its platform category's rate — the
 *      category itself first, then its parent (rates are set on top-level
 *      categories, products are often filed under a child);
 *   4. then DEFAULT_COMMISSION_PERCENT.
 * `categoryRates` is every linked platform category's rate followed by the
 * parents' rates, in that order.
 */
export function resolveTerms(product: CommissionProduct, categoryRates: Dec[] = []): CommissionTerms | null {
  const percent = num(product.commissionPercent);
  if (percent !== null) {
    return {
      percent,
      flatPaise: paise(product.commissionFlat),
      minPaise: paise(product.commissionMin),
      maxPaise: paise(product.commissionMax),
      source: "PRODUCT",
      ...chargeFlags(product),
    };
  }
  if (product.kind !== PRODUCT_KINDS.OUTLET) return null;
  const rate = categoryRates.map(num).find((r) => r !== null);
  return {
    ...(rate != null ? { percent: rate, source: "CATEGORY" as const } : { percent: DEFAULT_COMMISSION_PERCENT, source: "DEFAULT" as const }),
    ...chargeFlags(product),
  };
}

/** Category rates in lookup order, from a product's linked platform categories. */
export function categoryRatesOf(
  categories: Array<{ category: { commissionRate: Dec; ownerOutletId?: string | null; parent?: { commissionRate: Dec } | null } }>
): Dec[] {
  const platform = categories.filter((c) => !c.category.ownerOutletId);
  return [...platform.map((c) => c.category.commissionRate), ...platform.map((c) => c.category.parent?.commissionRate)];
}

/**
 * Commission on a line, in paise. `paidPaise` is what the customer paid for
 * the whole line after the outlet's own coupon. Never more than was paid.
 */
export function commissionPaise(terms: CommissionTerms, paidPaise: number, quantity: number): number {
  let total = (paidPaise * terms.percent) / 100 + (terms.flatPaise ?? 0) * quantity;
  if (terms.minPaise != null) total = Math.max(total, terms.minPaise * quantity);
  if (terms.maxPaise != null) total = Math.min(total, terms.maxPaise * quantity);
  return Math.max(0, Math.min(paidPaise, Math.round(total)));
}

/** "12% + ₹5, min ₹10, max ₹200" — for forms, statements and approvals. */
export function describeTerms(t: Pick<CommissionTerms, "percent" | "flatPaise" | "minPaise" | "maxPaise">): string {
  const r = (p: number) => `₹${(p / 100).toLocaleString("en-IN")}`;
  return [
    `${t.percent}%`,
    t.flatPaise ? `+ ${r(t.flatPaise)}` : null,
    t.minPaise != null ? `min ${r(t.minPaise)}` : null,
    t.maxPaise != null ? `max ${r(t.maxPaise)}` : null,
  ]
    .filter(Boolean)
    .join(t.minPaise != null || t.maxPaise != null ? ", " : " ")
    .replace(", +", " +");
}

/** Parse a stored snapshot back; anything malformed counts as no terms. */
export function termsFromJson(value: unknown): CommissionTerms | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (typeof v.percent !== "number") return null;
  const opt = (k: string) => (typeof v[k] === "number" ? (v[k] as number) : undefined);
  return {
    percent: v.percent,
    flatPaise: opt("flatPaise"),
    minPaise: opt("minPaise"),
    maxPaise: opt("maxPaise"),
    source: (v.source as CommissionTerms["source"]) ?? "PRODUCT",
    ...(v.noGst === true ? { noGst: true as const } : {}),
    ...(v.noTcs === true ? { noTcs: true as const } : {}),
    ...(v.noGateway === true ? { noGateway: true as const } : {}),
  };
}

/** "No GST on commission · no TCS", or null when everything is charged. */
export function describeCharges(p: Pick<CommissionProduct, "chargeCommissionGst" | "chargeTcs" | "chargeGatewayFee">): string | null {
  const off = [
    p.chargeCommissionGst === false && "no GST on commission",
    p.chargeTcs === false && "no TCS",
    p.chargeGatewayFee === false && "no gateway fee",
  ].filter(Boolean) as string[];
  if (off.length === 0) return null;
  const text = off.join(" · ");
  return text[0].toUpperCase() + text.slice(1);
}

/** Terms as a reviewer or the admin enters them, in rupees. */
export const commissionTermsInput = z
  .object({
    percent: z.number().min(0, "Commission can't be negative").max(MAX_COMMISSION_PERCENT, `At most ${MAX_COMMISSION_PERCENT}%`),
    flat: z.number().min(0).max(100_000).nullable().optional(),
    min: z.number().min(0).max(100_000).nullable().optional(),
    max: z.number().min(0).max(100_000).nullable().optional(),
  })
  .strip()
  .refine((t) => t.min == null || t.max == null || t.min <= t.max, { message: "The minimum can't be above the maximum" });

export type CommissionTermsInput = z.infer<typeof commissionTermsInput>;

/** Product columns for approved terms (and the proposal cleared). */
export function productCommissionData(t: CommissionTermsInput) {
  return {
    commissionPercent: t.percent,
    commissionFlat: t.flat || null,
    commissionMin: t.min ?? null,
    commissionMax: t.max ?? null,
    proposedCommissionPercent: null,
  };
}

/** The product's approved terms as text, or null when it has none. */
export function describeProductTerms(p: Omit<CommissionProduct, "kind">): string | null {
  const t = resolveTerms({ ...p, kind: "PLATFORM" });
  return t ? describeTerms(t) : null;
}

/** The four commission inputs as typed (strings), for the admin forms. */
export type CommissionDraft = { percent: string; flat: string; min: string; max: string };

export const draftOf = (t?: Partial<Record<keyof CommissionDraft, number | null>> | null): CommissionDraft => ({
  percent: t?.percent == null ? "" : String(t.percent),
  flat: t?.flat == null ? "" : String(t.flat),
  min: t?.min == null ? "" : String(t.min),
  max: t?.max == null ? "" : String(t.max),
});

/** The draft as the actions take it; null when no percent is entered. */
export function termsOf(d: CommissionDraft): CommissionTermsInput | null {
  if (d.percent.trim() === "") return null;
  const n = (v: string) => (v.trim() === "" ? null : Number(v));
  return { percent: Number(d.percent), flat: n(d.flat), min: n(d.min), max: n(d.max) };
}
