"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { ShoppingBag } from "lucide-react";
import { addToCart } from "@/lib/actions/cart";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { track } from "@/components/customer/track";

export function AddToCartButton({
  variantId,
  quantity = 1,
  addOnVariantId,
  size = "lg",
  variant,
  className,
  children,
}: {
  size?: "lg" | "default" | "sm";
  variant?: "default" | "outline";
  variantId: string;
  /** Comes from the stepper on the product page; every other caller sends one. */
  quantity?: number;
  /** A second line added at the same quantity, e.g. the planter paired on the PDP. */
  addOnVariantId?: string;
  className?: string;
  /** Visible label. Must start with the action ("Add…") so the name matches what is read. */
  children?: React.ReactNode;
}) {
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      size={size}
      variant={variant}
      className={className}
      disabled={isPending}
      aria-busy={isPending}
      onClick={() => {
        startTransition(async () => {
          try {
            await addToCart(variantId, quantity);
            if (addOnVariantId) await addToCart(addOnVariantId, quantity);
          } catch (error) {
            const message = error instanceof Error ? error.message : "";
            toast.error(
              message === "Not authenticated"
                ? "Sign in to add this to your cart"
                : message || "Could not add this to your cart. Try again."
            );
            return;
          }
          track("ADD_TO_CART");
          // Adding from a sticky bar can happen with the cart icon off screen,
          // so the confirmation has to be said out loud rather than implied by
          // a badge the shopper cannot see.
          toast.success(addOnVariantId ? "Both added to your cart" : "Added to your cart");
        });
      }}
    >
      <ButtonSpinner pending={isPending}>
        <ShoppingBag data-icon="inline-start" />
      </ButtonSpinner>
      {isPending ? "Adding…" : (children ?? "Add to cart")}
    </Button>
  );
}
