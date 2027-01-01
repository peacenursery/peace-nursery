import Image from "next/image";
import Link from "next/link";
import { Star } from "lucide-react";
import { AddToCartButton } from "@/components/customer/add-to-cart-button";
import { Button } from "@/components/ui/button";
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
    variants: { id: string; name?: string; price: unknown; comparePrice?: unknown | null; isActive?: boolean }[];
    media: { url: string; alt?: string | null }[];
  };
  className?: string;
  /** Omitted entirely when nobody has reviewed the product yet. */
  rating?: { average: number; count: number };
  priority?: boolean;
}

/**
 * Catalogue card — imagery leads, one link for the photo and words, then the
 * two buy buttons. They buy the size whose price is shown. Rounded image well
 * (not the arch) so grids stay aligned.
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
  // With several sizes, say which one the buttons are about.
  const itemName = sizeCount > 1 && firstVariant?.name ? `${product.name}, ${firstVariant.name}` : product.name;

  return (
    // `h-full`: the link stretches and pins the price row to the bottom, but
    // only if the card fills the grid cell — without it, cards in one row
    // ended at different heights with their buttons staggered.
    <div
      className={cn(
        "group @container flex h-full flex-col overflow-hidden rounded-[1.75rem] bg-pn-ivory p-2 ring-1 ring-pn-neutral-200 transition-[box-shadow,transform] duration-300 hover:-translate-y-1 hover:shadow-pn-md hover:ring-pn-sage-300 motion-reduce:hover:translate-y-0",
        className
      )}
    >
      <Link href={`/shop/${product.slug}`} className="flex flex-1 flex-col rounded-[1.35rem]">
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
            <ImagePlaceholder label="Product photo" />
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
            <span className="mt-auto flex flex-wrap items-baseline gap-x-1.5 pt-4">
              {sizeCount > 1 && (
                <span className="text-xs text-muted-foreground">From</span>
              )}
              <PriceDisplay price={price} comparePrice={comparePrice} />
            </span>
          )}
        </div>
      </Link>

      {firstVariant && (
        // Side by side where both labels fit, stacked on a two-up phone grid.
        <div className="grid gap-2 px-1 pb-1 @min-[15rem]:grid-cols-2">
          <AddToCartButton
            variantId={firstVariant.id}
            itemName={itemName}
            variant="outline"
            className="gap-1.5 px-2 text-sm"
          />
          <Button size="lg" asChild className="px-2 text-sm">
            <Link href={`/checkout?buy=${firstVariant.id}:1`} prefetch={false} aria-label={`Buy now: ${itemName}`}>
              Buy now
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}
