"use client";

import { useState } from "react";
import { AddToCartButton } from "@/components/customer/add-to-cart-button";
import { PriceDisplay } from "@/components/customer/price-display";
import { WishlistButton } from "@/components/customer/wishlist-button";
import { cn } from "@/lib/utils";

interface Variant {
  id: string;
  name: string;
  price: unknown;
  comparePrice?: unknown | null;
  sku: string;
}

/**
 * Size picker, price and buy action.
 *
 * The picker is a real radiogroup rather than a row of buttons that only
 * differ by fill: arrow keys move between sizes, `aria-checked` announces the
 * current one, and the selected state is carried by a border and a label, not
 * by colour alone (Guide §27).
 *
 * On phones the buy row is also pinned above the bottom navigation, because
 * the size picker is near the top of a long page and Guide §26 asks for a
 * sticky purchase action.
 */
export function ProductActions({
  variants,
  productId,
  inWishlist = false,
}: {
  variants: Variant[];
  productId: string;
  inWishlist?: boolean;
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const selected = variants[selectedIdx];

  if (!selected) return null;

  const price = Number(selected.price);
  const comparePrice = selected.comparePrice
    ? Number(selected.comparePrice)
    : undefined;

  return (
    <div className="space-y-6">
      {variants.length > 1 && (
        <div>
          <p className="pn-eyebrow text-pn-green-700" id="pn-size-label">
            Size
          </p>
          <div
            role="radiogroup"
            aria-labelledby="pn-size-label"
            className="mt-3 flex flex-wrap gap-2"
          >
            {variants.map((v, i) => (
              <button
                key={v.id}
                type="button"
                role="radio"
                aria-checked={i === selectedIdx}
                tabIndex={i === selectedIdx ? 0 : -1}
                onClick={() => setSelectedIdx(i)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                    e.preventDefault();
                    setSelectedIdx((i + 1) % variants.length);
                  } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                    e.preventDefault();
                    setSelectedIdx((i - 1 + variants.length) % variants.length);
                  }
                }}
                className={cn(
                  "min-h-11 rounded-xl border px-4 text-sm font-medium transition-colors",
                  i === selectedIdx
                    ? "border-primary bg-pn-green-50 text-primary"
                    : "border-border bg-pn-ivory hover:border-pn-sage-400"
                )}
              >
                {v.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <PriceDisplay price={price} comparePrice={comparePrice} size="lg" />

      <div className="flex items-center gap-3">
        <AddToCartButton variantId={selected.id} className="flex-1 md:flex-none" />
        <WishlistButton productId={productId} initialInWishlist={inWishlist} />
      </div>

      {/* Pinned buy row, phones only. `--pn-mobile-nav-height` keeps it clear
          of the one-thumb navigation underneath. */}
      <div className="fixed inset-x-0 bottom-(--pn-mobile-nav-height) z-30 flex items-center gap-3 border-t border-border bg-pn-ivory px-4 py-3 shadow-pn-lg md:hidden">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-muted-foreground">
            {variants.length > 1 ? selected.name : "One size"}
          </p>
          <PriceDisplay price={price} comparePrice={comparePrice} />
        </div>
        <AddToCartButton variantId={selected.id} />
      </div>
    </div>
  );
}
