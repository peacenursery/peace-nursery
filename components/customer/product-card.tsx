import Image from "next/image";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PriceDisplay } from "@/components/customer/price-display";
import { cn } from "@/lib/utils";

interface ProductCardProps {
  product: {
    name: string;
    slug: string;
    isFeatured?: boolean;
    quickEnabled?: boolean;
    variants: { price: unknown; comparePrice?: unknown | null }[];
    media: { url: string; alt?: string | null }[];
  };
  className?: string;
  /** Resolved for the visitor's location. Undefined means "location unknown". */
  quickAvailable?: boolean;
}

export function ProductCard({ product, quickAvailable, className }: ProductCardProps) {
  const firstVariant = product.variants[0];
  const primaryImage = product.media[0];
  const price = firstVariant ? Number(firstVariant.price) : 0;
  const comparePrice = firstVariant?.comparePrice
    ? Number(firstVariant.comparePrice)
    : undefined;

  return (
    <Link href={`/shop/${product.slug}`} className={cn("group", className)}>
      <Card className="overflow-hidden transition-shadow hover:shadow-md">
        <div className="relative aspect-square bg-muted">
          {primaryImage ? (
            <Image
              src={primaryImage.url}
              alt={primaryImage.alt || product.name}
              fill
              className="object-cover transition-transform group-hover:scale-105"
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-muted-foreground">
              No image
            </div>
          )}
          <div className="absolute top-2 left-2 flex gap-1">
            {product.quickEnabled && quickAvailable && (
              <Badge variant="secondary" className="bg-pn-marigold text-pn-charcoal">
                Quick ⚡
              </Badge>
            )}
            {product.isFeatured && (
              <Badge variant="default">Featured</Badge>
            )}
          </div>
        </div>
        <CardContent className="pt-3">
          <h3 className="font-medium leading-snug line-clamp-2">
            {product.name}
          </h3>
          {firstVariant && (
            <PriceDisplay
              price={price}
              comparePrice={comparePrice}
              className="mt-1"
            />
          )}
        </CardContent>
      </Card>
    </Link>
  );
}
