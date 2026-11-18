"use client";

import { useState, useTransition } from "react";
import { applyCoupon, removeCoupon } from "@/lib/actions/commerce";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Tag, X } from "lucide-react";
import { ButtonSpinner } from "@/components/ui/loaders";

export function CouponInput({
  appliedCoupon,
}: {
  appliedCoupon?: string;
}) {
  const [code, setCode] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleApply() {
    const trimmed = code.trim();
    if (!trimmed) return;

    startTransition(async () => {
      const result = await applyCoupon(trimmed);
      if (result && result.couponDiscount > 0) {
        toast.success(`Coupon "${trimmed.toUpperCase()}" applied!`);
        setCode("");
      } else {
        toast.error("Invalid or ineligible coupon code.");
      }
    });
  }

  function handleRemove() {
    startTransition(async () => {
      await removeCoupon();
      toast.success("Coupon removed.");
    });
  }

  if (appliedCoupon) {
    return (
      <div className="flex items-center justify-between gap-3">
        <p className="flex min-w-0 items-center gap-2 text-sm">
          <Tag className="size-4 shrink-0 text-pn-green-700" aria-hidden />
          <span className="truncate">
            <span className="text-muted-foreground">Coupon</span>{" "}
            <span className="font-semibold">{appliedCoupon}</span> applied
          </span>
        </p>
        <Button
          variant="ghost"
          size="icon-lg"
          onClick={handleRemove}
          disabled={isPending}
          aria-busy={isPending}
          aria-label={`Remove coupon ${appliedCoupon}`}
        >
          <ButtonSpinner pending={isPending}>
            <X className="size-4" aria-hidden />
          </ButtonSpinner>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex gap-2">
      <Input
        placeholder="Coupon code"
        aria-label="Coupon code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && handleApply()}
        disabled={isPending}
        // The input drops to 32px from `md`; the lg button does not, so the
        // pair sat at two heights on desktop.
        className="flex-1"
      />
      <Button
        variant="outline"
        size="lg"
        onClick={handleApply}
        disabled={isPending || !code.trim()}
        aria-busy={isPending}
      >
        <ButtonSpinner pending={isPending} />
        {isPending ? "Applying…" : "Apply"}
      </Button>
    </div>
  );
}
