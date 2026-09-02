"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { removeFromWishlist } from "@/lib/actions/wishlist";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";
import { toast } from "sonner";

export function WishlistRemoveButton({ productId }: { productId: string }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  return (
    <Button
      variant="outline"
      size="icon-sm"
      disabled={isPending}
      onClick={() => {
        startTransition(async () => {
          const result = await removeFromWishlist(productId);
          if (result.success) {
            router.refresh();
          } else {
            toast.error("Failed to remove item");
          }
        });
      }}
      aria-label="Remove from wishlist"
    >
      <X className="size-4" />
    </Button>
  );
}
