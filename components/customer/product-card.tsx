import Image from "next/image";
import Link from "next/link";
import { Star } from "lucide-react";
import { PriceDisplay } from "@/components/customer/price-display";
import { IconPottedPlant, IconQuickBolt } from "@/components/shared/icons";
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
        "pn-card group flex flex-col overflow-hidden transition-shadow duration-300 hover:shadow-pn-md",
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
            <IconPottedPlant className="size-14" />
          </span>
        )}

        {rating && (
          <span className="pn-numeric absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-pn-neutral-0/95 px-2.5 py-1 text-xs font-semibold shadow-pn-xs backdrop-blur-sm">
            {rating.average.toFixed(1)}
            {/* A star is marigold everywhere else on the internet, and the
                accent has budget to spend. It was Green-600, which read as a
                second brand mark rather than a rating. */}
            <Star
              className="size-3 fill-pn-marigold text-pn-marigold"
              aria-hidden
            />
            <span className="font-normal text-pn-neutral-600">
              {rating.count}
            </span>
            <span className="sr-only">
              out of 5, from {rating.count}{" "}
              {rating.count === 1 ? "review" : "reviews"}
            </span>
          </span>
        )}

        {showQuick && (
          <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-pn-marigold py-1 pr-2.5 pl-1.5 text-[0.6875rem] font-semibold text-pn-charcoal">
            <IconQuickBolt className="size-3.5" accent="var(--pn-charcoal)" />
            Quick
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4 md:p-5">
        <h3 className="truncate text-base leading-snug font-semibold">
          {product.name}
        </h3>

        {product.shortDescription && (
          <p className="mt-1 truncate text-sm text-muted-foreground">
            {product.shortDescription}
          </p>
        )}

        {firstVariant && (
          <div className="mt-auto flex items-center justify-between gap-3 pt-4">
            <PriceDisplay price={price} comparePrice={comparePrice} />

            {/* Not a <button>: it sits inside the card's own anchor. */}
            <span className="hidden shrink-0 items-center justify-center rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-colors group-hover:bg-[color-mix(in_oklch,var(--primary),black_14%)] sm:inline-flex">
              View product
            </span>
          </div>
        )}
      </div>
    </Link>
  );
}
