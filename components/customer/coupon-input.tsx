"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { applyCoupon } from "@/lib/actions/commerce";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tag, X } from "lucide-react";
import { ButtonSpinner } from "@/components/ui/loaders";

export type CouponOffer = { code: string; description: string; discount: number };

// Gift card codes are 16 characters from lib/gift-cards.ts's alphabet, in fours.
const GIFT_CARD = /^([A-Z0-9]{4}-){3}[A-Z0-9]{4}$|^[A-HJ-NP-Z2-9]{16}$/;

/**
 * The cart's code box. An applied coupon lives in the URL (?coupon=), so the
 * cart's total shows it and the Checkout link carries it on.
 */
export function CouponInput({
  appliedCoupon,
  rejected,
  offers = [],
}: {
  appliedCoupon?: string;
  /** Why the coupon in the URL didn't apply, if it didn't. */
  rejected?: string;
  /** Coupons this cart qualifies for, to apply with one tap. */
  offers?: CouponOffer[];
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(rejected ?? null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const pathname = usePathname();

  function apply(raw: string) {
    const trimmed = raw.trim().toUpperCase();
    if (!trimmed) return;
    setError(null);
    if (GIFT_CARD.test(trimmed.replace(/\s+/g, ""))) {
      setError("That's a gift card. Use it at checkout, under Payment.");
      return;
    }
    startTransition(async () => {
      try {
        const result = await applyCoupon(trimmed);
        if (result && result.couponDiscount > 0) {
          setCode("");
          router.replace(`${pathname}?coupon=${encodeURIComponent(trimmed)}`, { scroll: false });
        } else {
          setError(
            result?.rejectedRules.find((r) => r.ruleType === "COUPON_RULE")?.reason ??
              "That code doesn't work on this cart."
          );
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not check that code");
      }
    });
  }

  if (appliedCoupon) {
    return (
      <div className="flex items-center justify-between gap-3">
        <p className="flex min-w-0 items-center gap-2 text-sm">
          <Tag className="size-4 shrink-0 text-pn-green-700" aria-hidden />
          <span className="truncate">
            <span className="font-semibold">{appliedCoupon}</span> applied
          </span>
        </p>
        <Button
          variant="ghost"
          size="icon-lg"
          onClick={() => router.replace(pathname, { scroll: false })}
          aria-label={`Remove coupon ${appliedCoupon}`}
        >
          <X className="size-4" aria-hidden />
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {offers.length > 0 && (
        <ul className="space-y-2" aria-label="Coupons for this cart">
          {offers.map((o) => (
            <li key={o.code}>
              <button
                type="button"
                onClick={() => apply(o.code)}
                disabled={isPending}
                className="flex w-full items-center gap-3 rounded-lg border border-dashed border-pn-green-700 bg-pn-sage-100 px-3 py-2 text-left text-sm transition-colors hover:bg-pn-sage-200"
              >
                <Tag className="size-4 shrink-0 text-pn-green-700" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="font-mono font-semibold">{o.code}</span>
                  <span className="block truncate text-xs text-muted-foreground">{o.description}</span>
                </span>
                <span className="shrink-0 font-medium text-pn-green-700">Save ₹{Math.round(o.discount).toLocaleString("en-IN")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Input
          placeholder="Coupon code"
          aria-label="Coupon code"
          aria-invalid={!!error}
          aria-describedby={error ? "coupon-error" : undefined}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && apply(code)}
          disabled={isPending}
          className="flex-1"
        />
        <Button
          variant="outline"
          size="lg"
          onClick={() => apply(code)}
          disabled={isPending || !code.trim()}
          aria-busy={isPending}
        >
          <ButtonSpinner pending={isPending} />
          {isPending ? "Applying…" : "Apply"}
        </Button>
      </div>
      {error && (
        <p id="coupon-error" role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
