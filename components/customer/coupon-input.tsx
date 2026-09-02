"use client";

import { useState, useTransition } from "react";
import { applyCoupon, removeCoupon } from "@/lib/actions/commerce";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Loader2, Tag, X } from "lucide-react";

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
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Tag className="size-4 text-green-600" />
          <Badge variant="secondary" className="text-green-600">
            {appliedCoupon}
          </Badge>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={handleRemove}
          disabled={isPending}
        >
          {isPending ? <Loader2 className="size-4 animate-spin" /> : <X className="size-4" />}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex gap-2">
      <Input
        placeholder="Coupon code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && handleApply()}
        disabled={isPending}
        className="flex-1"
      />
      <Button
        variant="outline"
        size="sm"
        onClick={handleApply}
        disabled={isPending || !code.trim()}
      >
        {isPending ? <Loader2 className="size-4 animate-spin" /> : "Apply"}
      </Button>
    </div>
  );
}
