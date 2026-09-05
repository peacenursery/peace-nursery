"use client";

import { useOptimistic, useTransition } from "react";
import { addToWishlist, removeFromWishlist } from "@/lib/actions/wishlist";
import { Button } from "@/components/ui/button";
import { Heart } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface WishlistButtonProps {
  productId: string;
  initialInWishlist?: boolean;
}

export function WishlistButton({
  productId,
  initialInWishlist = false,
}: WishlistButtonProps) {
  const [isPending, startTransition] = useTransition();
  const [optimisticInWishlist, setOptimistic] = useOptimistic(initialInWishlist);

  function handleToggle() {
    startTransition(async () => {
      setOptimistic(!optimisticInWishlist);

      const result = optimisticInWishlist
        ? await removeFromWishlist(productId)
        : await addToWishlist(productId);

      if (!result.success) {
        toast.error(result.error ?? "Something went wrong");
      }
    });
  }

  return (
    <Button
      variant="outline"
      size="icon-lg"
      onClick={handleToggle}
      disabled={isPending}
      aria-pressed={optimisticInWishlist}
      aria-label={optimisticInWishlist ? "Remove from wishlist" : "Add to wishlist"}
    >
      {/* Botanical Green, not red-500: the palette has no red outside the
          functional error family, and a saved item is not an error. */}
      <Heart
        className={cn(
          "size-5 transition-colors",
          optimisticInWishlist
            ? "fill-primary text-primary"
            : "text-muted-foreground"
        )}
      />
    </Button>
  );
}
