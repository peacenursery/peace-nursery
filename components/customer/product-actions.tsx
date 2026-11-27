"use client";

import { createElement, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Minus, Plus } from "lucide-react";
import { AddToCartButton } from "@/components/customer/add-to-cart-button";
import { PriceDisplay } from "@/components/customer/price-display";
import { WishlistButton } from "@/components/customer/wishlist-button";
import { PlanterPicker, shapeFor } from "@/components/customer/planter-picker";
import { ASSURANCES, AssuranceList } from "@/components/customer/assurance-list";
import { IconPottedPlant } from "@/components/shared/icons";
import { PincodeChecker } from "@/components/customer/pincode-checker";
import {
  fitHint,
  inchesOf,
  matchPlanters,
  splitSizeName,
  type PlanterOffer,
} from "@/lib/plant-sizing";
import { cn } from "@/lib/utils";

interface Variant {
  id: string;
  name: string;
  price: unknown;
  comparePrice?: unknown | null;
  sku: string;
}

/** The most one outlet here can send of each size, against its low-stock warning line. */
export type VariantStock = Record<string, { available: number; threshold: number }>;

/** Nobody buys 40 of one plant by accident; stock caps it lower still. */
const MAX_QUANTITY = 10;

const formatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/**
 * Size picker, the plant-or-plant-with-planter choice, and the buy action.
 *
 * The pickers are real radiogroups rather than rows of buttons that only
 * differ by fill: arrow keys move between options, `aria-checked` announces
 * the current one, and the selected state is carried by a border and a check,
 * not by colour alone (Guide §27).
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
  isPlant = false,
  planters = [],
  stock = {},
  notDelivered = null,
  initialPincode,
  children,
}: {
  variants: Variant[];
  productId: string;
  productName: string;
  inWishlist?: boolean;
  variantStyle?: "size" | "planter";
  isPlant?: boolean;
  planters?: PlanterOffer[];
  stock?: VariantStock;
  /** Why nothing here can be sent to the visitor at all, e.g. "Not delivered to 834001". */
  notDelivered?: string | null;
  initialPincode?: string;
  /** Shown between the buy panel and the delivery check. */
  children?: React.ReactNode;
}) {
  // Open on a size that can actually be bought, when there is one.
  const [selectedIdx, setSelectedIdx] = useState(() =>
    Math.max(0, variants.findIndex((v) => (stock[v.id]?.available ?? 0) > 0))
  );
  const [quantity, setQuantity] = useState(1);
  const [withPlanter, setWithPlanter] = useState(false);
  const [planterId, setPlanterId] = useState<string | null>(null);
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

  const selectedInches = inchesOf(selected.name);
  const offers = isPlant ? matchPlanters(planters, selectedInches) : [];
  const offer = offers.find((o) => o.productId === planterId) ?? offers[0] ?? null;
  const addingPlanter = withPlanter && offer !== null;
  const total = price + (addingPlanter ? offer.variant.price : 0);

  const selectedStock = stock[selected.id];
  // One outlet sends a whole line, so its stock is the ceiling.
  const maxQuantity = notDelivered ? 0 : Math.min(MAX_QUANTITY, selectedStock?.available ?? 0);
  const unavailable = notDelivered ?? (maxQuantity <= 0 ? "Out of stock near you" : null);
  const qty = Math.max(1, Math.min(quantity, maxQuantity));
  const lowStock =
    selectedStock &&
    selectedStock.available > 0 &&
    selectedStock.available <= selectedStock.threshold
      ? selectedStock.available
      : null;

  const ctaLabel = unavailable ? (
    unavailable
  ) : addingPlanter ? (
    "Add both to cart"
  ) : isPlant ? (
    <>
      Add to cart
      <span className="hidden font-normal opacity-85 sm:inline">
        {" "}and bring it home
      </span>
    </>
  ) : (
    "Add to cart"
  );

  const stickyDetail = addingPlanter
    ? `${selected.name} with planter`
    : variants.length > 1
      ? selected.name
      : "One size";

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
        <SizeCards
          variants={variants}
          selectedIdx={selectedIdx}
          onSelect={setSelectedIdx}
        />
      )}

      {(selectedInches !== null && variantStyle === "size") || lowStock !== null ? (
        <div aria-live="polite" className="-mt-3 space-y-1 text-sm">
          {selectedInches !== null && variantStyle === "size" && (
            <p className="text-muted-foreground">
              <span className="font-semibold text-foreground">
                {selectedInches}-inch pot.
              </span>{" "}
              {fitHint(selectedInches)}
            </p>
          )}
          {lowStock !== null && (
            <p className="font-semibold text-pn-gold-700">
              Only {lowStock} left in this size
            </p>
          )}
        </div>
      ) : null}

      {!offer && <PriceDisplay price={price} comparePrice={comparePrice} size="lg" />}

      <div className="rounded-panel bg-pn-green-50 p-3 ring-1 ring-pn-green-100 sm:p-4">
        {offer && (
          <>
            <div
              role="radiogroup"
              aria-label="Plant only, or with a planter"
              className="grid grid-cols-2 gap-2.5"
            >
              <OptionCard
                checked={!addingPlanter}
                onSelect={() => setWithPlanter(false)}
                onMove={() => setWithPlanter(true)}
                title="Plant only"
                price={<PriceDisplay price={price} comparePrice={comparePrice} />}
                detail="Just the plant"
              />
              <OptionCard
                checked={addingPlanter}
                onSelect={() => setWithPlanter(true)}
                onMove={() => setWithPlanter(false)}
                title="With a planter"
                tag="Ready to display"
                price={
                  <span className="pn-numeric text-base font-semibold">
                    {formatter.format(price + offer.variant.price)}
                  </span>
                }
                detail={`Plant + ${formatter.format(offer.variant.price)} planter`}
              />
            </div>

            {/* Progressive disclosure: the planter only takes up room once
                someone has asked for one. */}
            <div
              className={cn(
                "grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
                addingPlanter ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
              )}
            >
              <div className="overflow-hidden" inert={!addingPlanter}>
                <div className="pt-2.5">
                  {offers.length > 1 ? (
                    <PlanterPicker
                      label="Pick a planter"
                      options={offers.map((o) => ({
                        id: o.productId,
                        name: o.name,
                        price: o.variant.price,
                      }))}
                      selectedId={offer.productId}
                      onSelect={setPlanterId}
                    />
                  ) : (
                    <PlanterRow
                      name={offer.name}
                      variantName={offer.variant.name}
                      slug={offer.slug}
                      price={offer.variant.price}
                    />
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        <AssuranceList
          className={cn("px-1", offer && "mt-4")}
          lines={[
            ...(addingPlanter && selectedInches !== null
              ? [`Planter sized for the ${selectedInches}-inch pot`]
              : []),
            ASSURANCES.healthy,
            ASSURANCES.care,
            ...(isPlant ? [ASSURANCES.reminders] : []),
          ]}
        />

        <div ref={buyRowRef} className="mt-4 flex items-center gap-2.5">
          <QuantityStepper value={qty} max={maxQuantity} onChange={setQuantity} />
          <AddToCartButton
            variantId={selected.id}
            quantity={qty}
            addOnVariantId={addingPlanter ? offer.variant.id : undefined}
            disabled={unavailable !== null}
            className="min-w-0 flex-1"
          >
            {ctaLabel}
          </AddToCartButton>
          <WishlistButton productId={productId} initialInWishlist={inWishlist} />
        </div>
      </div>

      {children}

      {/* Keyed by size: a check answers for the size it was asked about. */}
      <PincodeChecker
        key={selected.id}
        productId={productId}
        variantId={selected.id}
        initialPincode={initialPincode}
      />

      {/* Pinned buy row, phones only. `--pn-mobile-nav-height` keeps it clear
          of the one-thumb navigation underneath. `mb-0`: the parent's
          `space-y-6` gives this (not-last) child a 24px bottom margin, which
          on a fixed box lifts it off the nav and leaves a strip of page
          showing. `data-pn-buy-bar` lifts the chat bubble above it
          (globals.css). */}
      <div
        data-pn-buy-bar
        className="fixed inset-x-0 bottom-(--pn-mobile-nav-height) z-30 mb-0 flex items-center gap-3 border-t border-border bg-pn-ivory px-4 py-3 shadow-pn-lg md:hidden"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-muted-foreground">{stickyDetail}</p>
          <PriceDisplay price={total} comparePrice={addingPlanter ? undefined : comparePrice} />
        </div>
        <AddToCartButton
          variantId={selected.id}
          quantity={qty}
          addOnVariantId={addingPlanter ? offer.variant.id : undefined}
          disabled={unavailable !== null}
        >
          {unavailable ?? (addingPlanter ? "Add both" : "Add to cart")}
        </AddToCartButton>
      </div>

      {/* Desktop bar, revealed on scroll. `translate-y` rather than a mount
          so it slides rather than snapping into the layout. */}
      <div
        aria-hidden={!showStickyBar}
        className={cn(
          "fixed inset-x-0 bottom-0 z-30 hidden border-t border-border bg-pn-ivory/95 backdrop-blur-sm  duration-200 md:block",
          showStickyBar ? "translate-y-0" : "translate-y-full"
        )}
      >
        <div className="pn-container flex items-center gap-6 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{productName}</p>
            <p className="truncate text-xs text-muted-foreground">{stickyDetail}</p>
          </div>

          <PriceDisplay price={total} comparePrice={addingPlanter ? undefined : comparePrice} />

          <QuantityStepper value={qty} max={maxQuantity} onChange={setQuantity} />

          <AddToCartButton
            variantId={selected.id}
            quantity={qty}
            addOnVariantId={addingPlanter ? offer.variant.id : undefined}
            disabled={unavailable !== null}
            // Not reachable by Tab while the bar is off screen — otherwise
            // focus disappears into a control nobody can see.
            {...(showStickyBar ? {} : { className: "pointer-events-none" })}
          >
            {unavailable ?? (addingPlanter ? "Add both to cart" : "Add to cart")}
          </AddToCartButton>
        </div>
      </div>
    </div>
  );
}

/**
 * Sizes as visible cards rather than a dropdown, each with a plant drawn to
 * its relative size, so the choice is seen before it is read. Hovering or
 * focusing a card answers the question a size label cannot — where would it
 * actually go — without adding a line of text per card.
 */
function SizeCards({
  variants,
  selectedIdx,
  onSelect,
}: {
  variants: Variant[];
  selectedIdx: number;
  onSelect: (index: number) => void;
}) {
  const last = variants.length - 1;

  return (
    <div>
      <p className="pn-eyebrow text-pn-green-700" id="pn-size-label">
        Choose a size
      </p>
      <div
        role="radiogroup"
        aria-labelledby="pn-size-label"
        className={cn(
          "mt-3 grid gap-2.5",
          variants.length === 2 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3"
        )}
      >
        {variants.map((v, i) => {
          const active = i === selectedIdx;
          const [title, detail] = splitSizeName(v.name);
          const inches = inchesOf(v.name);
          const tipId = `pn-size-tip-${v.id}`;
          // Drawn smallest to largest in catalogue order, which is how sizes
          // are sorted in the admin.
          const iconSize = 20 + Math.round((i / Math.max(last, 1)) * 14);

          return (
            <div key={v.id} className="group relative">
              <button
                type="button"
                role="radio"
                aria-checked={active}
                aria-describedby={inches !== null ? tipId : undefined}
                tabIndex={active ? 0 : -1}
                onClick={() => onSelect(i)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                    e.preventDefault();
                    onSelect((i + 1) % variants.length);
                  } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                    e.preventDefault();
                    onSelect((i - 1 + variants.length) % variants.length);
                  }
                }}
                className={cn(
                  "relative flex min-h-16 w-full items-center gap-3 rounded-inset border py-2.5 pr-7 pl-3 text-left transition-colors",
                  active
                    ? "border-primary bg-pn-green-50"
                    : "border-border bg-pn-ivory hover:border-pn-sage-400"
                )}
              >
                {/* The icon goes on phones: two cards to a row leaves room for
                    the size name or the drawing, and the name matters. */}
                <span className="hidden size-10 shrink-0 items-end justify-center rounded-full bg-pn-sage-100 pb-1.5 text-pn-green-700 sm:flex">
                  <IconPottedPlant style={{ width: iconSize, height: iconSize }} />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold sm:truncate">
                    {title}
                    {detail && (
                      <span className="font-normal text-muted-foreground"> {detail}</span>
                    )}
                  </span>
                  <span className="pn-numeric block text-sm">
                    {formatter.format(Number(v.price))}
                  </span>
                </span>
                {active && (
                  <span className="absolute top-2 right-2 flex size-4.5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check className="size-3" strokeWidth={3} aria-hidden />
                  </span>
                )}
              </button>

              {inches !== null && (
                <span
                  role="tooltip"
                  id={tipId}
                  className={cn(
                    "pointer-events-none absolute bottom-full z-10 mb-2 hidden w-max max-w-56 translate-y-1 rounded-inset bg-pn-ivory px-3 py-2 text-xs leading-snug text-pn-charcoal opacity-0 shadow-pn-md ring-1 ring-pn-green-100 transition-[opacity,translate] duration-200 ease-out group-hover:translate-y-0 group-hover:opacity-100 group-has-focus-visible:translate-y-0 group-has-focus-visible:opacity-100 motion-reduce:transition-none md:block",
                    i === 0 ? "left-0" : i === last ? "right-0" : "left-1/2 -translate-x-1/2"
                  )}
                >
                  {fitHint(inches)}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function OptionCard({
  checked,
  onSelect,
  onMove,
  title,
  tag,
  price,
  detail,
}: {
  checked: boolean;
  onSelect: () => void;
  /** Two options, so every arrow key lands on the other one. */
  onMove: () => void;
  title: string;
  tag?: string;
  price: React.ReactNode;
  detail: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      tabIndex={checked ? 0 : -1}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(e.key)) {
          e.preventDefault();
          onMove();
        }
      }}
      className={cn(
        "relative flex flex-col items-start gap-1 rounded-card border bg-pn-ivory px-3.5 pt-4 pb-3 text-left transition-[border-color,box-shadow,transform] duration-200 ",
        checked
          ? "border-primary shadow-pn-sm"
          : "border-transparent hover:border-pn-sage-400"
      )}
    >
      {tag && (
        <span className="absolute -top-2.5 right-3 rounded-full bg-primary px-2 py-0.5 text-[0.6875rem] font-semibold text-primary-foreground">
          {tag}
        </span>
      )}
      <span className="flex w-full items-center justify-between gap-2 text-sm font-semibold">
        {title}
        <span
          aria-hidden
          className={cn(
            "flex size-4.5 shrink-0 items-center justify-center rounded-full border",
            checked ? "border-primary bg-primary text-primary-foreground" : "border-pn-sage-400"
          )}
        >
          {checked && <Check className="size-3" strokeWidth={3} />}
        </span>
      </span>
      {price}
      <span className="text-xs text-muted-foreground">{detail}</span>
    </button>
  );
}

function PlanterRow({
  name,
  variantName,
  slug,
  price,
}: {
  name: string;
  variantName: string;
  slug: string;
  price: number;
}) {
  return (
    <div className="flex items-center gap-3 rounded-card bg-pn-ivory px-3 py-2.5">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-inset bg-pn-sage-100 text-pn-green-700">
        {createElement(shapeFor(`${name} ${variantName}`), { className: "size-7" })}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{name}</span>
        <span className="block text-xs text-muted-foreground">
          {variantName}, {formatter.format(price)}
        </span>
      </span>
      <Link
        href={`/shop/${slug}`}
        className="shrink-0 text-xs font-semibold text-primary underline underline-offset-4 hover:no-underline"
      >
        See planter
      </Link>
    </div>
  );
}

function QuantityStepper({
  value,
  max,
  onChange,
}: {
  value: number;
  max: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex shrink-0 items-center rounded-lg border border-border bg-pn-ivory">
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
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label="Increase quantity"
        className="flex size-10 items-center justify-center rounded-r-lg transition-colors hover:bg-pn-sage-100 disabled:opacity-40"
      >
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}
