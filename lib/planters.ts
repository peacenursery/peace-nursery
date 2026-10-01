import "server-only";
import { getCachedPlanterOffers } from "@/lib/data/catalogue";
import type { PlanterOffer } from "@/lib/plant-sizing";

/**
 * Published planters that can be offered beside a plant, featured first.
 * Prices come straight from the catalogue — a pairing never carries a
 * discount the checkout engine does not know about.
 *
 * Every plant page and every cart holding a plant asks for the same few pots,
 * so the lookup is shared through the data cache (see lib/data/catalogue.ts).
 * Variant price edits expire it.
 */
export async function getPlanterOffers(limit = 4): Promise<PlanterOffer[]> {
  return getCachedPlanterOffers(limit);
}
