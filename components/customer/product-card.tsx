import Image from "next/image";
import Link from "next/link";
import { Zap } from "lucide-react";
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
  priority?: boolean;
}

/**
 * The image well is an arch, the same shape the rest of the site uses, on a
 * Sage field. That is not decoration: the catalogue currently has zero
 * ProductMedia rows, so the card has to look deliberate while it is empty
 * rather than showing a grey box captioned "No image". When photography
 * arrives it drops into the same frame with no other change.
 *
 * Imagery dominates and nothing competes with it (Guide §10) — one Quick badge
 * at most, no coloured chrome, and the surface is Ivory on the Cream page.
 */
export function ProductCard({
  product,
  quickAvailable,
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
        "group flex flex-col rounded-2xl bg-pn-ivory p-2 ring-1 ring-foreground/8 transition-shadow hover:shadow-pn-md",
        className
      )}
    >
      <div className="pn-arch relative aspect-4/5 bg-pn-sage-100">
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
          <span className="flex h-full items-center justify-center text-pn-sage-400">
            <LeafMark className="size-10" />
          </span>
        )}

        {showQuick && (
          <span className="absolute top-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full bg-pn-marigold px-2.5 py-1 text-[0.6875rem] font-semibold text-pn-charcoal">
            <Zap className="size-3" aria-hidden />
            Quick
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1 px-2 pt-3 pb-2">
        <h3 className="line-clamp-2 text-sm leading-snug font-medium">
          {product.name}
        </h3>
        {firstVariant && (
          <PriceDisplay
            price={price}
            comparePrice={comparePrice}
            className="mt-auto pt-1"
          />
        )}
      </div>
    </Link>
  );
}
