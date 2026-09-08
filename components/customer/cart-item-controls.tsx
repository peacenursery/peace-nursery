"use client";

import { useTransition } from "react";
import { updateCartItemQuantity, removeFromCart } from "@/lib/actions/cart";
import { Button } from "@/components/ui/button";
import { Minus, Plus, Trash2 } from "lucide-react";

export function CartItemControls({
  itemId,
  quantity,
}: {
  itemId: string;
  quantity: number;
}) {
  const [isPending, startTransition] = useTransition();

  function handleQuantity(newQty: number) {
    startTransition(async () => {
      await updateCartItemQuantity(itemId, newQty);
    });
  }

  function handleRemove() {
    startTransition(async () => {
      await removeFromCart(itemId);
    });
  }

  return (
    // Every control here was an icon with no accessible name and a 28px hit
    // area. Names added, sizes raised to the 44px floor.
    <div className="flex items-center gap-1">
      <div className="flex items-center rounded-inset border border-border">
        <Button
          variant="ghost"
          size="icon-lg"
          disabled={isPending || quantity <= 1}
          onClick={() => handleQuantity(quantity - 1)}
          aria-label="Reduce quantity"
        >
          <Minus />
        </Button>
        <span
          className="w-8 text-center text-sm font-medium tabular-nums"
          aria-live="polite"
        >
          {quantity}
          <span className="sr-only"> in cart</span>
        </span>
        <Button
          variant="ghost"
          size="icon-lg"
          disabled={isPending}
          onClick={() => handleQuantity(quantity + 1)}
          aria-label="Increase quantity"
        >
          <Plus />
        </Button>
      </div>
      <Button
        variant="ghost"
        size="icon-lg"
        disabled={isPending}
        onClick={handleRemove}
        aria-label="Remove from cart"
        className="text-muted-foreground hover:text-destructive"
      >
        <Trash2 />
      </Button>
    </div>
  );
}
