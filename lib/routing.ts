import "server-only";
import { prisma } from "@/lib/prisma";
import { bundleAvailability } from "@/lib/bundles";
import type { Coverage, OutletRef } from "@/lib/coverage";
import { candidateSources } from "@/lib/delivery-availability";
import { sellableStock } from "@/lib/outlet-products";
import { qualityScores } from "@/lib/quality";
import {
  COD_MAX_ORDER_RUPEES,
  DELIVERY_RESTRICTIONS,
  GATEWAY_FEE_RATE,
  MIN_CONTRIBUTION_MARGIN_RUPEES,
  OUTLET_TYPES,
  QUALITY_ALERT_SCORE,
  PRODUCT_KINDS,
} from "@/lib/constants";

/**
 * The router (docs/MARKETPLACE_PLAN.md §6): which outlet sends each line of
 * a cart, grouped into as few deliveries as it can.
 *
 *   1. An outlet product goes with its own outlet.
 *   2. A platform product rides along with an outlet already sending
 *      something, when that outlet has it.
 *   3. Otherwise the outlet that can send the most of what is left wins —
 *      one that can send it all is simply the best case — nearest local
 *      outlet first, couriers last. Repeat until nothing is left.
 *   4. A line nobody can send is unavailable, with the reason.
 *
 * The cart, checkout and order placement all call this with the same
 * coverage, so the deliveries the customer is shown are the ones placed.
 *
 * Preference is the coverage order (distance, then courier ETA), except an
 * outlet scoring below QUALITY_ALERT_SCORE drops behind the healthy ones in
 * its group (local or courier): still used when it's the only one with stock.
 * ponytail: a demotion, not the weighted score of plan §6.1; weigh distance
 * against score when there are enough outlets per area for it to matter.
 */

export type RouteLine = {
  variantId: string;
  quantity: number;
  isBundle: boolean;
  /** What the customer pays per unit, in paise — for the partner margin check. */
  unitPrice: number;
  productName: string;
  product: {
    kind: string;
    ownerOutletId: string | null;
    deliveryRestriction: string;
    /** Set when the platform product sells to partners on commission, not supply price. */
    commissionPercent?: unknown;
  };
  /**
   * False when the product is no longer on sale (not PUBLISHED, or the size
   * switched off) — set for a new order only; re-routing a placed order
   * still sends what the customer already bought.
   */
  sellable?: boolean;
};

export type DeliveryGroup = {
  outlet: OutletRef;
  mode: "LOCAL" | "COURIER";
  variantIds: string[];
  /** Lines this outlet won't take cash on delivery for (Inventory.codEnabled). */
  noCod?: string[];
};

export type RoutePlan = {
  groups: DeliveryGroup[];
  unavailable: Array<{ variantId: string; productName: string; reason: string }>;
};

/**
 * May this order be paid in cash at the door? Only when the market offers
 * it, every delivery goes with a local outlet's riders who take cash (no
 * courier collects for us), each outlet takes cash for every product it is
 * sending (its own choice, per product), and the total is under the COD cap.
 */
export function codAllowed(coverage: Coverage, plan: RoutePlan, totalRupees: number): boolean {
  return (
    !!coverage.market?.codEnabled &&
    plan.groups.length > 0 &&
    plan.unavailable.length === 0 &&
    totalRupees <= COD_MAX_ORDER_RUPEES &&
    plan.groups.every((g) => g.mode === "LOCAL" && g.outlet.codEnabled === true && !g.noCod?.length)
  );
}

/** The lines that rule cash on delivery out, by the outlet's per-product choice. */
export function noCodVariants(plan: RoutePlan): string[] {
  return plan.groups.flatMap((g) => g.noCod ?? []);
}

/** Is a partner's supply price still worth routing a platform line to? (plan §5) */
function viable(unitPricePaise: number, supplyPrice: number | null): boolean {
  if (supplyPrice === null) return true;
  const price = unitPricePaise / 100;
  return price - supplyPrice - price * GATEWAY_FEE_RATE >= MIN_CONTRIBUTION_MARGIN_RUPEES;
}

function unavailableReason(line: RouteLine, coverage: Coverage, hasSources: boolean): string {
  if (hasSources) return "Out of stock near you";
  if (line.product.kind === PRODUCT_KINDS.OUTLET) return `Its nursery doesn't deliver to ${coverage.pincode}`;
  if (line.product.deliveryRestriction === DELIVERY_RESTRICTIONS.LOCAL_ONLY) {
    return `Delivered locally only — not available at ${coverage.pincode}`;
  }
  return `Not available at ${coverage.pincode}`;
}

export async function route(
  lines: RouteLine[],
  coverage: Coverage,
  /** Outlets already tried for these lines (a rejection or a lapsed offer). */
  exclude: string[] = []
): Promise<RoutePlan> {
  const withdrawn = lines.filter((l) => l.sellable === false);
  if (withdrawn.length > 0) {
    const rest = await route(lines.filter((l) => l.sellable !== false), coverage, exclude);
    return {
      ...rest,
      unavailable: [
        ...withdrawn.map((l) => ({ variantId: l.variantId, productName: l.productName, reason: "No longer sold" })),
        ...rest.unavailable,
      ],
    };
  }
  const sourcesOf = new Map(
    lines.map((l) => [
      l.variantId,
      candidateSources(l.product, coverage).filter((o) => !exclude.includes(o.id)),
    ])
  );
  const outletIds = [...new Set([...sourcesOf.values()].flat().map((o) => o.id))];

  const plainIds = lines.filter((l) => !l.isBundle).map((l) => l.variantId);
  const stock = plainIds.length
    ? await prisma.inventory.findMany({
        where: {
          variantId: { in: plainIds },
          outletId: { in: outletIds },
          // A partner's count nobody confirmed lately isn't trusted (PRD §5.1 rule 10).
          ...sellableStock(),
        },
        select: {
          variantId: true,
          outletId: true,
          available: true,
          supplyPrice: true,
          codEnabled: true,
          outlet: { select: { type: true } },
        },
      })
    : [];

  // Which outlets can fill each line on their own, in preference order.
  const fillers = new Map<string, OutletRef[]>();
  for (const line of lines) {
    const can: OutletRef[] = [];
    for (const outlet of sourcesOf.get(line.variantId)!) {
      if (line.isBundle) {
        if ((await bundleAvailability(line.variantId, outlet.id)) >= line.quantity) can.push(outlet);
        continue;
      }
      const row = stock.find((s) => s.variantId === line.variantId && s.outletId === outlet.id);
      if (!row || row.available < line.quantity) continue;
      // On commission the margin is the commission itself, set by Peace
      // Nursery; only a supply-price line can be priced below its cost.
      const partnerPlatformLine =
        line.product.kind === PRODUCT_KINDS.PLATFORM &&
        row.outlet.type === OUTLET_TYPES.PARTNER &&
        line.product.commissionPercent == null;
      if (partnerPlatformLine && !viable(line.unitPrice, row.supplyPrice === null ? null : Number(row.supplyPrice))) {
        continue;
      }
      can.push(outlet);
    }
    fillers.set(line.variantId, can);
  }

  const scores = await qualityScores(outletIds);
  const weak = (o: OutletRef) => (scores.get(o.id) ?? 1) < QUALITY_ALERT_SCORE;
  // Stable: healthy outlets keep their distance order, weak ones follow.
  const healthyFirst = (list: OutletRef[]) => [...list.filter((o) => !weak(o)), ...list.filter(weak)];

  const groups = new Map<string, DeliveryGroup>();
  const add = (outlet: OutletRef, variantId: string) => {
    const group = groups.get(outlet.id) ?? {
      outlet,
      mode: coverage.local.some((l) => l.id === outlet.id) ? "LOCAL" : "COURIER",
      variantIds: [],
      noCod: [],
    };
    group.variantIds.push(variantId);
    const row = stock.find((s) => s.variantId === variantId && s.outletId === outlet.id);
    if (row && !row.codEnabled) group.noCod!.push(variantId);
    groups.set(outlet.id, group);
  };

  const unavailable: RoutePlan["unavailable"] = [];
  let open: RouteLine[] = [];
  for (const line of lines) {
    const can = fillers.get(line.variantId)!;
    if (can.length === 0) {
      unavailable.push({
        variantId: line.variantId,
        productName: line.productName,
        reason: unavailableReason(line, coverage, sourcesOf.get(line.variantId)!.length > 0),
      });
    } else if (line.product.kind === PRODUCT_KINDS.OUTLET) {
      add(can[0], line.variantId);
    } else {
      open.push(line);
    }
  }

  // Ride along with a delivery that is happening anyway.
  open = open.filter((line) => {
    const rider = healthyFirst(fillers.get(line.variantId)!).find((o) => groups.has(o.id));
    if (rider) add(rider, line.variantId);
    return !rider;
  });

  // Fewest new deliveries: the outlet covering most of what is left, again
  // and again. Ties go to the more preferred outlet (earlier in coverage).
  const preference = [...healthyFirst(coverage.local), ...healthyFirst(coverage.courier)];
  while (open.length > 0) {
    let best: OutletRef | null = null;
    let bestCount = 0;
    for (const outlet of preference) {
      const count = open.filter((l) => fillers.get(l.variantId)!.some((o) => o.id === outlet.id)).length;
      if (count > bestCount) {
        best = outlet;
        bestCount = count;
      }
    }
    const chosen = best!;
    open = open.filter((line) => {
      const fits = fillers.get(line.variantId)!.some((o) => o.id === chosen.id);
      if (fits) add(chosen, line.variantId);
      return !fits;
    });
  }

  return { groups: [...groups.values()], unavailable };
}
