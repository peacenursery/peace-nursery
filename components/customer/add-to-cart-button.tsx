"use client";

import { useTransition } from "react";
import { addToCart } from "@/lib/actions/cart";
import { Button } from "@/components/ui/button";
import { ShoppingCart } from "lucide-react";

export function AddToCartButton({ variantId }: { variantId: string }) {
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      size="lg"
      disabled={isPending}
      onClick={() => {
        startTransition(async () => {
          await addToCart(variantId);
        });
      }}
    >
      <ShoppingCart data-icon="inline-start" />
      {isPending ? "Adding…" : "Add to Cart"}
    </Button>
  );
}
