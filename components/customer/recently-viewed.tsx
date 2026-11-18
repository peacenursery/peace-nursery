"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { RECENTLY_VIEWED_KEY } from "@/components/customer/track-recently-viewed";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";

interface RecentProduct {
  id: string;
  name: string;
  slug: string;
  price: number | null;
  image: string | null;
}

const formatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** `exclude`: the page's own product, which the tracker has just recorded. */
export function RecentlyViewed({ exclude }: { exclude?: string }) {
  const [products, setProducts] = useState<RecentProduct[]>([]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(RECENTLY_VIEWED_KEY);
      if (!stored) return;

      const parsed: unknown = JSON.parse(stored);
      const slugs = Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === "string" && s !== exclude) : [];
      if (slugs.length === 0) return;

      const params = slugs.slice(0, 8).map((s) => `slugs=${encodeURIComponent(s)}`).join("&");
      fetch(`/api/search?${params}`)
        .then(async (res) => {
          if (!res.ok) return;
          const data = await res.json();
          setProducts(Array.isArray(data) ? data : []);
        })
        .catch(() => {});
    } catch {
      // localStorage may not be available
    }
  }, [exclude]);

  if (products.length === 0) return null;

  return (
    <section>
      <h2 className="text-xl">Where you have been</h2>
      <ScrollArea className="mt-3 w-full">
        <div className="flex gap-3 pb-2">
          {products.map((product) => (
            <Link
              key={product.id}
              href={`/shop/${product.slug}`}
              className="pn-card group w-36 shrink-0 overflow-hidden"
            >
              {/* Square and frameless, matching ProductCard — this rail sits
                  directly under a grid of them. */}
              <div className="relative aspect-square bg-pn-sage-100">
                {product.image ? (
                  <Image
                    src={product.image}
                    alt=""
                    fill
                    className="object-cover duration-500"
                    sizes="144px"
                  />
                ) : (
                  <ImagePlaceholder label="Product photo" compact />
                )}
              </div>
              <div className="p-3">
                <p className="line-clamp-2 text-xs leading-snug font-medium">
                  {product.name}
                </p>
                {product.price !== null && (
                  <p className="mt-1 text-xs font-medium text-muted-foreground tabular-nums">
                    {formatter.format(product.price)}
                  </p>
                )}
              </div>
            </Link>
          ))}
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </section>
  );
}
