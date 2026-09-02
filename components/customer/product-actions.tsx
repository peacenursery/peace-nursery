"use client";

import { useState } from "react";
import { AddToCartButton } from "@/components/customer/add-to-cart-button";
import { PriceDisplay } from "@/components/customer/price-display";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Variant {
  id: string;
  name: string;
  price: unknown;
  comparePrice?: unknown | null;
  sku: string;
}

export function ProductActions({ variants }: { variants: Variant[] }) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const selected = variants[selectedIdx];

  if (!selected) return null;

  return (
    <div className="space-y-4">
      {variants.length > 1 && (
        <div>
          <p className="mb-2 text-sm font-medium text-muted-foreground">
            Variant
          </p>
          <div className="flex flex-wrap gap-2">
            {variants.map((v, i) => (
              <Button
                key={v.id}
                variant={i === selectedIdx ? "default" : "outline"}
                size="sm"
                onClick={() => setSelectedIdx(i)}
                className={cn(
                  i === selectedIdx && "ring-2 ring-ring ring-offset-2"
                )}
              >
                {v.name}
              </Button>
            ))}
          </div>
        </div>
      )}

      <PriceDisplay
        price={Number(selected.price)}
        comparePrice={
          selected.comparePrice ? Number(selected.comparePrice) : undefined
        }
        className="text-xl"
      />

      <AddToCartButton variantId={selected.id} />
    </div>
  );
}
