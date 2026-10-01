import Image from "next/image";
import Link from "next/link";
import { Star } from "lucide-react";
import { PriceDisplay } from "@/components/customer/price-display";
import { TiltCard } from "@/components/customer/tilt-card";
import { StatusBadges } from "@/components/customer/status-badges";
import { IconQuickBolt } from "@/components/shared/icons";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";
import { QUICK_COMMERCE_ENABLED } from "@/lib/constants";
import { cn } from "@/lib/utils";

interface ProductCardProps {
  product: {
    name: string;
    slug: string;
    shortDescription?: string | null;
    isFeatured?: boolean;
    difficulty?: string | null;
    petSafe?: boolean | null;
    quickEnabled?: boolean;
    variants: { price: unknown; comparePrice?: unknown | null; isActive?: boolean }[];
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
 * Catalogue card — imagery leads, soft 3D tilt on hover, one link for the
 * whole tile. Rounded image well (not the arch) so grids stay aligned.
 */
export function ProductCard({
  product,
  quickAvailable,
  rating,
  priority = false,
  className,
}: ProductCardProps) {
  const sellable = product.variants.filter((v) => v.isActive !== false);
  // The cheapest size is the honest "from" price; the first one is only the
  // first the admin happened to list.
  const firstVariant = sellable.reduce<(typeof sellable)[number] | undefined>(
    (lowest, v) => (!lowest || Number(v.price) < Number(lowest.price) ? v : lowest),
    undefined
  );
  const primaryImage = product.media[0];
  const price = firstVariant ? Number(firstVariant.price) : 0;
  const comparePrice = firstVariant?.comparePrice
    ? Number(firstVariant.comparePrice)
    : undefined;
  const sizeCount = sellable.length;
  const showQuick =
    QUICK_COMMERCE_ENABLED && Boolean(product.quickEnabled && quickAvailable);

  return (
    <TiltCard className={className}>
      <Link
        href={`/shop/${product.slug}`}
        className={cn(
          "pn-card group flex h-full flex-col overflow-hidden transition-[box-shadow,transform] duration-300 hover:shadow-pn-md active:scale-[0.99]"
        )}
      >
        <div className="relative aspect-square overflow-hidden bg-pn-sage-100">
          {primaryImage ? (
            <Image
              src={primaryImage.url}
              alt={primaryImage.alt || product.name}
              fill
              priority={priority}
              className="object-cover transition-transform duration-500 group-hover:scale-[1.05]"
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            />
          ) : (
            <ImagePlaceholder label="Product photo" hint="1:1, on a plain cream ground" />
          )}

          <StatusBadges
            product={product}
            max={1}
            size="sm"
            className="absolute top-3 right-3"
          />

          {rating && (
            <span className="pn-numeric absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-pn-neutral-0/95 px-2.5 py-1 text-xs font-semibold shadow-pn-xs backdrop-blur-sm">
              {rating.average.toFixed(1)}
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

          {sizeCount > 1 && (
            <p className="mt-2 text-xs font-medium text-pn-green-700">
              {sizeCount} sizes to choose from
            </p>
          )}

          {firstVariant && (
            <div className="mt-auto flex items-center justify-between gap-3 pt-4">
              <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
                {sizeCount > 1 && (
                  <span className="text-xs text-muted-foreground">From</span>
                )}
                <PriceDisplay price={price} comparePrice={comparePrice} />
              </span>

              <span className="hidden shrink-0 items-center justify-center rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-[colors,transform] duration-300 group-hover:translate-x-0.5 group-hover:bg-[color-mix(in_oklch,var(--primary),black_14%)] sm:inline-flex">
                View product
              </span>
            </div>
          )}
        </div>
      </Link>
    </TiltCard>
  );
}
