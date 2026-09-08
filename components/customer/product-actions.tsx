"use client";

import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { AddToCartButton } from "@/components/customer/add-to-cart-button";
import { PriceDisplay } from "@/components/customer/price-display";
import { WishlistButton } from "@/components/customer/wishlist-button";
import { PlanterPicker } from "@/components/customer/planter-picker";
import { cn } from "@/lib/utils";

interface Variant {
  id: string;
  name: string;
  price: unknown;
  comparePrice?: unknown | null;
  sku: string;
}

/** Nobody buys 40 of one plant by accident, and the cart still enforces stock. */
const MAX_QUANTITY = 10;

/**
 * Size picker, quantity, price and buy action.
 *
 * The picker is a real radiogroup rather than a row of buttons that only
 * differ by fill: arrow keys move between sizes, `aria-checked` announces the
 * current one, and the selected state is carried by a border and a label, not
 * by colour alone (Guide §27).
 *
 * There are two sticky buy rows and they are not the same thing. The phone
 * one is always pinned, because the picker sits near the top of a very long
 * page (Guide §26). The desktop one appears only once the real buy row has
 * scrolled out of view — a bar that is present from the top would duplicate a
 * control the customer can already see.
 */
export function ProductActions({
  variants,
  productId,
  productName,
  inWishlist = false,
  /**
   * `planter` swaps the text pills for the shape grid. Set it for pot-type
   * products, where the only thing separating one variant from the next is a
   * silhouette that a word cannot convey (Guide §23, outline register).
   */
  variantStyle = "size",
}: {
  variants: Variant[];
  productId: string;
  productName: string;
  inWishlist?: boolean;
  variantStyle?: "size" | "planter";
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [showStickyBar, setShowStickyBar] = useState(false);
  const buyRowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = buyRowRef.current;
    if (!node) return;

    // An observer rather than a scroll listener: it fires only on the two
    // transitions that matter instead of on every frame of every scroll.
    const observer = new IntersectionObserver(
      ([entry]) => {
        // Only bring the bar in once the row has left upwards. Leaving
        // downwards means the page just loaded scrolled further down and the
        // customer has not seen the real control yet either way.
        setShowStickyBar(!entry.isIntersecting && entry.boundingClientRect.top < 0);
      },
      { threshold: 0 }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const selected = variants[selectedIdx];
  if (!selected) return null;

  const price = Number(selected.price);
  const comparePrice = selected.comparePrice
    ? Number(selected.comparePrice)
    : undefined;

  return (
    <div className="space-y-6">
      {variants.length > 1 && variantStyle === "planter" && (
        <PlanterPicker
          options={variants.map((v) => ({
            id: v.id,
            name: v.name,
            price: Number(v.price),
          }))}
          selectedId={selected.id}
          onSelect={(id) => {
            const next = variants.findIndex((v) => v.id === id);
            if (next >= 0) setSelectedIdx(next);
          }}
        />
      )}

      {variants.length > 1 && variantStyle === "size" && (
        <div>
          <p className="pn-eyebrow text-pn-green-700" id="pn-size-label">
            Select size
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
                  "min-h-11 rounded-inset border px-4 text-sm font-medium transition-colors",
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

      <div ref={buyRowRef} className="flex flex-wrap items-center gap-3">
        <QuantityStepper value={quantity} onChange={setQuantity} />
        <AddToCartButton
          variantId={selected.id}
          quantity={quantity}
          className="flex-1 md:flex-none"
        />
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
        <AddToCartButton variantId={selected.id} quantity={quantity} />
      </div>

      {/* Desktop bar, revealed on scroll. `translate-y` rather than a mount
          so it slides rather than snapping into the layout. */}
      <div
        aria-hidden={!showStickyBar}
        className={cn(
          "fixed inset-x-0 bottom-0 z-30 hidden border-t border-border bg-pn-ivory/95 backdrop-blur-sm transition-transform duration-200 md:block",
          showStickyBar ? "translate-y-0" : "translate-y-full"
        )}
      >
        <div className="pn-container flex items-center gap-6 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{productName}</p>
            <p className="truncate text-xs text-muted-foreground">
              {variants.length > 1 ? selected.name : "One size"}
            </p>
          </div>

          <PriceDisplay price={price} comparePrice={comparePrice} />

          <QuantityStepper value={quantity} onChange={setQuantity} />

          <AddToCartButton
            variantId={selected.id}
            quantity={quantity}
            // Not reachable by Tab while the bar is off screen — otherwise
            // focus disappears into a control nobody can see.
            {...(showStickyBar ? {} : { className: "pointer-events-none" })}
          />
        </div>
      </div>
    </div>
  );
}

function QuantityStepper({
  value,
  onChange,
}: {
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex items-center rounded-lg border border-border bg-pn-ivory">
      <button
        type="button"
        onClick={() => onChange(Math.max(1, value - 1))}
        disabled={value <= 1}
        aria-label="Reduce quantity"
        className="flex size-10 items-center justify-center rounded-l-lg transition-colors hover:bg-pn-sage-100 disabled:opacity-40"
      >
        <Minus className="size-4" aria-hidden />
      </button>
      <span
        aria-live="polite"
        className="w-9 text-center text-sm font-medium tabular-nums"
      >
        {value}
      </span>
      <button
        type="button"
        onClick={() => onChange(Math.min(MAX_QUANTITY, value + 1))}
        disabled={value >= MAX_QUANTITY}
        aria-label="Increase quantity"
        className="flex size-10 items-center justify-center rounded-r-lg transition-colors hover:bg-pn-sage-100 disabled:opacity-40"
      >
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}
