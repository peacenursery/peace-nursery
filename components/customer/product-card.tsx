import Image from "next/image";
import Link from "next/link";
import { Star, Zap } from "lucide-react";
import { PriceDisplay } from "@/components/customer/price-display";
import { LeafMark } from "@/components/shared/leaf-mark";
import { cn } from "@/lib/utils";

interface ProductCardProps {
  product: {
    name: string;
    slug: string;
    shortDescription?: string | null;
    isFeatured?: boolean;
    quickEnabled?: boolean;
    variants: { price: unknown; comparePrice?: unknown | null }[];
    media: { url: string; alt?: string | null }[];
  };
  className?: string;
  /** Resolved for the visitor's location. Undefined means "location unknown". */
  quickAvailable?: boolean;
  /** Omitted entirely when nobody has reviewed the product yet. */
  rating?: { average: number; count: number };
  priority?: boolean;
}

/**
 * The catalogue card.
 *
 * The whole card is one link, and "View product" is a visual affordance
 * inside it rather than a second anchor — nesting a link inside a link is
 * invalid, and two tab stops to one destination is worse for a keyboard than
 * one. It is styled as a button because that is what makes the card read as
 * shoppable at a glance.
 *
 * The image is a plain rounded rectangle here, not the site's arch: the arch
 * frames a single hero image well, but repeated twelve times across a grid it
 * fights the alignment of the rows. The arch stays on the product page.
 *
 * Imagery dominates and nothing competes with it (Guide §10) — the rating
 * pill and one Quick badge are the only things allowed on top of the photo.
 */
export function ProductCard({
  product,
  quickAvailable,
  rating,
  priority = false,
  className,
}: ProductCardProps) {
  const firstVariant = product.variants[0];
  const primaryImage = product.media[0];
  const price = firstVariant ? Number(firstVariant.price) : 0;
  const comparePrice = firstVariant?.comparePrice
    ? Number(firstVariant.comparePrice)
    : undefined;
  const showQuick = Boolean(product.quickEnabled && quickAvailable);

  return (
    <Link
      href={`/shop/${product.slug}`}
      className={cn(
        "group flex flex-col overflow-hidden rounded-3xl bg-pn-ivory ring-1 ring-foreground/8 transition-shadow hover:shadow-pn-md",
        className
      )}
    >
      <div className="relative aspect-square bg-pn-sage-100">
        {primaryImage ? (
          <Image
            src={primaryImage.url}
            alt={primaryImage.alt || product.name}
            fill
            priority={priority}
            className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
          />
        ) : (
          /* The catalogue still has products with no photography. */
          <span className="flex h-full items-center justify-center text-pn-sage-400">
            <LeafMark className="size-10" />
          </span>
        )}

        {rating && (
          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-lg bg-pn-neutral-0/95 px-2 py-1 text-xs font-semibold shadow-pn-xs">
            {rating.average.toFixed(1)}
            <Star
              className="size-3 fill-pn-green-600 text-pn-green-600"
              aria-hidden
            />
            <span className="font-normal text-pn-neutral-600">
              | {rating.count}
            </span>
            <span className="sr-only">
              out of 5, from {rating.count}{" "}
              {rating.count === 1 ? "review" : "reviews"}
            </span>
          </span>
        )}

        {showQuick && (
          <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-pn-marigold px-2.5 py-1 text-[0.6875rem] font-semibold text-pn-charcoal">
            <Zap className="size-3" aria-hidden />
            Quick
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <h3 className="truncate text-base leading-snug font-semibold">
          {product.name}
        </h3>

        {product.shortDescription && (
          <p className="mt-1 truncate text-sm text-pn-green-700">
            {product.shortDescription}
          </p>
        )}

        {firstVariant && (
          <div className="mt-4 flex items-center justify-between gap-3">
            <PriceDisplay price={price} comparePrice={comparePrice} />

            {/* Not a <button>: it sits inside the card's own anchor. */}
            <span className="hidden shrink-0 items-center justify-center rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-colors group-hover:bg-primary/90 sm:inline-flex">
              View product
            </span>
          </div>
        )}
      </div>
    </Link>
  );
}
