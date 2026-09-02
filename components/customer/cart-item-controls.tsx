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
    <div className="flex items-center gap-2">
      <div className="flex items-center rounded-lg border">
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={isPending || quantity <= 1}
          onClick={() => handleQuantity(quantity - 1)}
        >
          <Minus />
        </Button>
        <span className="w-8 text-center text-sm tabular-nums">{quantity}</span>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={isPending}
          onClick={() => handleQuantity(quantity + 1)}
        >
          <Plus />
        </Button>
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={isPending}
        onClick={handleRemove}
        className="text-destructive hover:text-destructive"
      >
        <Trash2 />
      </Button>
    </div>
  );
}
