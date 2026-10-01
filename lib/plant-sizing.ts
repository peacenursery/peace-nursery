/**
 * Pot-size reading and planter pairing, shared by the product page and the
 * cart. Pure functions on variant names: the catalogue already writes sizes
 * as "Medium (6 inch)", so no size column exists to read instead.
 */

/** A pot-type product offered beside a plant. Prices are the catalogue's own. */
export interface PlanterOffer {
  productId: string;
  slug: string;
  name: string;
  variants: { id: string; name: string; price: number }[];
}

/** "Medium (6 inch)" → 6. Null when a variant name carries no size. */
export function inchesOf(name: string): number | null {
  const match = name.match(/(\d+(?:\.\d+)?)\s*(?:-\s*)?(?:inch|in\b|")/i);
  return match ? Number(match[1]) : null;
}

/** "Medium (6 inch)" → ["Medium", "6 inch"]. */
export function splitSizeName(name: string): [string, string | null] {
  const match = name.match(/^(.*?)\s*\((.+)\)\s*$/);
  return match ? [match[1], match[2]] : [name, null];
}

/**
 * Where a pot of this size usually lives. Pot diameter, not plant height, so
 * it stays true across species — the same bands the size guide uses.
 */
export function fitHint(inches: number): string {
  if (inches <= 4) return "Fits a desk, windowsill or narrow shelf.";
  if (inches <= 6) return "Sits well on a side table, shelf or desk.";
  if (inches <= 9) return "Made for a floor corner or a low plant stand.";
  return "Wants a floor spot of its own.";
}

/** The smallest planter in each product that takes a pot of this size. */
export function matchPlanters(planters: PlanterOffer[], plantSize: number | null) {
  if (plantSize === null) return [];
  return planters.flatMap((planter) => {
    const fit = planter.variants
      .map((variant) => ({ variant, inches: inchesOf(variant.name) }))
      .filter(
        (v): v is { variant: PlanterOffer["variants"][number]; inches: number } =>
          v.inches !== null && v.inches >= plantSize
      )
      .sort((a, b) => a.inches - b.inches)[0];
    return fit ? [{ ...planter, variant: fit.variant }] : [];
  });
}
