"use client";

import { useEffect, useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { Check, ShoppingBag } from "lucide-react";
import { addToCart } from "@/lib/actions/cart";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { track } from "@/components/customer/track";
import { errorText } from "@/lib/user-error";

export function AddToCartButton({
  variantId,
  quantity = 1,
  addOnVariantId,
  size = "lg",
  variant,
  className,
  disabled = false,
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
  /** Can't be bought here (out of stock, not delivered); the label says why. */
  disabled?: boolean;
  /** Visible label. Must start with the action ("Add…") so the name matches what is read. */
  children?: React.ReactNode;
}) {
  const [isPending, startTransition] = useTransition();
  // A beat of "Added" on the button itself, where the shopper is looking.
  const [added, setAdded] = useState(false);
  useEffect(() => {
    if (!added) return;
    const t = setTimeout(() => setAdded(false), 1600);
    return () => clearTimeout(t);
  }, [added]);

  return (
    <Button
      size={size}
      variant={variant}
      className={className}
      disabled={disabled || isPending}
      aria-busy={isPending}
      onClick={() => {
        startTransition(async () => {
          try {
            await addToCart(variantId, quantity);
            if (addOnVariantId) await addToCart(addOnVariantId, quantity);
          } catch (error) {
            const message = errorText(error, "");
            toast.error(
              message === "Not authenticated"
                ? "Sign in to add this to your cart"
                : message || "Could not add this to your cart. Try again."
            );
            return;
          }
          track("ADD_TO_CART");
          setAdded(true);
          // Adding from a sticky bar can happen with the cart icon off screen,
          // so the confirmation has to be said out loud rather than implied by
          // a badge the shopper cannot see.
          toast.success(addOnVariantId ? "Both added to your cart" : "Added to your cart");
        });
      }}
    >
      <ButtonSpinner pending={isPending}>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={added ? "added" : "bag"}
            initial={{ scale: 0.3, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.3, opacity: 0 }}
            transition={{ type: "spring", stiffness: 500, damping: 22 }}
            className="inline-flex"
          >
            {added ? <Check data-icon="inline-start" /> : <ShoppingBag data-icon="inline-start" />}
          </motion.span>
        </AnimatePresence>
      </ButtonSpinner>
      {isPending ? "Adding…" : added ? "Added" : (children ?? "Add to cart")}
    </Button>
  );
}
