"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";

interface RecentProduct {
  id: string;
  name: string;
  slug: string;
  price: number | null;
  image: string | null;
}

const STORAGE_KEY = "pn-recently-viewed";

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
      const stored = localStorage.getItem(STORAGE_KEY);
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
      <h2 className="font-display text-lg font-semibold">Recently Viewed</h2>
      <ScrollArea className="mt-3 w-full">
        <div className="flex gap-3 pb-2">
          {products.map((product) => (
            <Link
              key={product.id}
              href={`/shop/${product.slug}`}
              className="group w-36 shrink-0"
            >
              <Card className="overflow-hidden">
                <div className="relative aspect-square bg-muted">
                  {product.image ? (
                    <Image
                      src={product.image}
                      alt={product.name}
                      fill
                      className="object-cover transition-transform group-hover:scale-105"
                      sizes="144px"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                      No image
                    </div>
                  )}
                </div>
                <CardContent className="p-2">
                  <p className="text-xs font-medium leading-snug line-clamp-2">
                    {product.name}
                  </p>
                  {product.price !== null && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {formatter.format(product.price)}
                    </p>
                  )}
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </section>
  );
}
