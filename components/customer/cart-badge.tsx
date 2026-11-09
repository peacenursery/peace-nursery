"use client";

import { motion } from "motion/react";
import { cn } from "@/lib/utils";

/**
 * The marigold count on the cart icon. Keyed by the count, so every change
 * remounts it and it pops — the one confirmation that an add landed when the
 * button is far from the cart icon.
 */
export function CartBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <motion.span
      key={count}
      aria-hidden
      initial={{ scale: 0.4 }}
      animate={{ scale: 1 }}
      transition={{ type: "spring", stiffness: 500, damping: 15 }}
      className={cn(
        "absolute flex size-4 items-center justify-center rounded-full bg-pn-marigold text-[10px] font-semibold text-pn-charcoal",
        className
      )}
    >
      {count > 9 ? "9+" : count}
    </motion.span>
  );
}
