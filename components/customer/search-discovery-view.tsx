"use client";

import Image from "next/image";
import { ArrowRight, Flame, TrendingUp } from "lucide-react";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";

export type Discover = {
  categories: { id: string; name: string; slug: string }[];
  products: { id: string; name: string; slug: string; price: number | null; image: string | null }[];
};

const formatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/**
 * The search panel before anything is typed: "Popular choices" and "Our
 * picks". Shared by the header search and the admin's preview of it.
 */
export function SearchDiscoveryView({
  discover,
  onCategory,
  onProduct,
}: {
  discover: Discover;
  onCategory: (slug: string) => void;
  onProduct: (slug: string) => void;
}) {
  return (
    <div className="p-4">
      {discover.categories.length > 0 && (
        <div>
          <p className="pn-eyebrow flex items-center gap-1.5 text-pn-green-700">
            <TrendingUp className="size-3.5" aria-hidden />
            Popular choices
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {discover.categories.map((category) => (
              <li key={category.id}>
                <button
                  type="button"
                  onClick={() => onCategory(category.slug)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-pn-green-600 px-3.5 text-sm font-medium text-pn-neutral-0 transition-colors hover:bg-pn-green-700"
                >
                  {category.name}
                  <ArrowRight className="size-3.5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {discover.products.length > 0 && (
        <div className="mt-5">
          <p className="pn-eyebrow flex items-center gap-1.5 text-pn-green-700">
            <Flame className="size-3.5" aria-hidden />
            Our picks
          </p>
          <ul className="mt-3 grid grid-cols-3 gap-3">
            {discover.products.map((product) => (
              <li key={product.id}>
                <button
                  type="button"
                  onClick={() => onProduct(product.slug)}
                  className="group block w-full overflow-hidden rounded-inset text-left ring-1 ring-foreground/8 transition-shadow hover:shadow-pn-sm"
                >
                  <span className="relative block aspect-square bg-pn-sage-100">
                    {product.image ? (
                      <Image
                        src={product.image}
                        alt=""
                        fill
                        className="object-cover duration-500"
                        sizes="140px"
                      />
                    ) : (
                      <ImagePlaceholder label="Product photo" compact />
                    )}
                  </span>
                  <span className="block p-2.5">
                    <span className="block truncate text-sm font-medium">
                      {product.name}
                    </span>
                    {product.price !== null && (
                      <span className="mt-0.5 block text-sm tabular-nums">
                        {formatter.format(product.price)}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
