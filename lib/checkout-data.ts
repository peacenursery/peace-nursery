import type { CartQuote } from "@/lib/actions/commerce";

/**
 * What the checkout page shows from a quote. One mapping for the first,
 * server-rendered quote and every re-quote the page asks for after.
 */
export function toCheckoutData(quote: CartQuote | null, fallbackSubtotal = 0) {
  return {
    unitPrices: Object.fromEntries(quote?.items.map((i) => [i.variantId, i.basePrice]) ?? []),
    deliveries: quote?.plan?.deliveries ?? [],
    unavailable: quote?.plan?.unavailable ?? [],
    codAvailable: quote?.plan?.codAvailable ?? false,
    codBlockedBy: quote?.plan?.codBlockedBy ?? [],
    subtotal: quote?.subtotal ?? fallbackSubtotal,
    promotionDiscount: quote?.promotionDiscount ?? 0,
    couponDiscount: quote?.couponDiscount ?? 0,
    pointsRedeemed: quote?.pointsRedeemed ?? 0,
    pointsDiscount: quote?.pointsDiscount ?? 0,
    maxRedeemablePoints: quote?.maxRedeemablePoints ?? 0,
    pointsBalance: quote?.pointsBalance ?? 0,
    deliveryFee: quote?.deliveryFee ?? 0,
    freeDelivery: quote?.freeDelivery ?? false,
    grandTotal: quote?.grandTotal ?? fallbackSubtotal,
    couponCode: quote?.couponCode,
  };
}
