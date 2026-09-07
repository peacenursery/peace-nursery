"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { ShoppingBag } from "lucide-react";
import { addToCart } from "@/lib/actions/cart";
import { Button } from "@/components/ui/button";

export function AddToCartButton({
  variantId,
  quantity = 1,
  className,
}: {
  variantId: string;
  /** Comes from the stepper on the product page; every other caller sends one. */
  quantity?: number;
  className?: string;
}) {
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      size="lg"
      className={className}
      disabled={isPending}
      onClick={() => {
        startTransition(async () => {
          await addToCart(variantId, quantity);
          // Adding from a sticky bar can happen with the cart icon off screen,
          // so the confirmation has to be said out loud rather than implied by
          // a badge the shopper cannot see.
          toast.success("Added to your cart");
        });
      }}
    >
      <ShoppingBag data-icon="inline-start" />
      {isPending ? "Adding…" : "Add to cart"}
    </Button>
  );
}
