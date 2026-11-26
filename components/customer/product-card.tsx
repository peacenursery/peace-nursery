import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Star } from "lucide-react";
import { PriceDisplay } from "@/components/customer/price-display";
import { StatusBadges } from "@/components/customer/status-badges";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";
import { cn } from "@/lib/utils";

interface ProductCardProps {
  product: {
    name: string;
    slug: string;
    shortDescription?: string | null;
    isFeatured?: boolean;
    difficulty?: string | null;
    petSafe?: boolean | null;
    /** Set on outlet products: the seller is named, platform products never are. */
    ownerOutlet?: { name: string } | null;
    variants: { price: unknown; comparePrice?: unknown | null; isActive?: boolean }[];
    media: { url: string; alt?: string | null }[];
  };
  className?: string;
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

  return (
    // `h-full`: the link inside already stretches and pins the price row to
    // the bottom, but only if this wrapper fills the grid cell — without it,
    // cards in one row ended at different heights with their buttons
    // staggered.
    <div className={cn("h-full", className)}>
      <Link
        href={`/shop/${product.slug}`}
        className={cn(
          "group flex h-full flex-col overflow-hidden rounded-[1.75rem] bg-pn-ivory p-2 ring-1 ring-pn-neutral-200 transition-[box-shadow,transform] duration-300 hover:-translate-y-1 hover:shadow-pn-md hover:ring-pn-sage-300 motion-reduce:hover:translate-y-0"
        )}
      >
        <div className="relative aspect-square overflow-hidden rounded-[1.35rem] bg-pn-sage-50">
          {primaryImage ? (
            <Image
              src={primaryImage.url}
              alt={primaryImage.alt || product.name}
              fill
              priority={priority}
              className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04] motion-reduce:transition-none"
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

        </div>

        <div className="flex flex-1 flex-col px-3 pt-4 pb-3 md:px-4">
          {/* Two lines, not one: on a two-up phone grid a truncated
              "Ceramic Planter …" no longer said which planter. */}
          <h3 className="line-clamp-2 text-base leading-snug font-semibold">
            {product.name}
          </h3>

          {product.ownerOutlet ? (
            <p className="mt-1 truncate text-sm text-muted-foreground">
              Sold by {product.ownerOutlet.name}
            </p>
          ) : (
            product.shortDescription && (
              <p className="mt-1 truncate text-sm text-muted-foreground">
                {product.shortDescription}
              </p>
            )
          )}

          {sizeCount > 1 && (
            <p className="mt-2 text-xs font-medium text-pn-green-700">
              {sizeCount} sizes to choose from
            </p>
          )}

          {firstVariant && (
            <div className="mt-auto flex items-end justify-between gap-3 pt-4">
              <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
                {sizeCount > 1 && (
                  <span className="text-xs text-muted-foreground">From</span>
                )}
                <PriceDisplay price={price} comparePrice={comparePrice} />
              </span>

              {/* The whole card is the link; this is its visible handle. */}
              <span
                aria-hidden
                className="grid size-10 shrink-0 place-items-center rounded-2xl border border-pn-green-200 text-pn-green-700 transition-colors duration-300 group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground"
              >
                <ArrowUpRight className="size-[1.125rem]" />
              </span>
            </div>
          )}
        </div>
      </Link>
    </div>
  );
}
