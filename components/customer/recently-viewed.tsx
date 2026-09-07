"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { RECENTLY_VIEWED_KEY } from "@/components/customer/track-recently-viewed";
import { LeafMark } from "@/components/shared/leaf-mark";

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

export function RecentlyViewed() {
  const [products, setProducts] = useState<RecentProduct[]>([]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(RECENTLY_VIEWED_KEY);
      if (!stored) return;

      const slugs: string[] = JSON.parse(stored);
      if (!Array.isArray(slugs) || slugs.length === 0) return;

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
  }, []);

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
              className="group w-36 shrink-0 overflow-hidden rounded-3xl bg-pn-ivory ring-1 ring-foreground/8"
            >
              {/* Square and frameless, matching ProductCard — this rail sits
                  directly under a grid of them. */}
              <div className="relative aspect-square bg-pn-sage-100">
                {product.image ? (
                  <Image
                    src={product.image}
                    alt=""
                    fill
                    className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                    sizes="144px"
                  />
                ) : (
                  <span className="flex h-full items-center justify-center text-pn-sage-400">
                    <LeafMark className="size-6" />
                  </span>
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
