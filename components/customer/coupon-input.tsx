"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { applyCoupon } from "@/lib/actions/commerce";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tag, X } from "lucide-react";
import { ButtonSpinner } from "@/components/ui/loaders";
import { errorText } from "@/lib/user-error";

export type CouponOffer = { code: string; description: string; discount: number };

// Gift card codes are 16 characters from lib/gift-cards.ts's alphabet, in fours.
const GIFT_CARD = /^([A-Z0-9]{4}-){3}[A-Z0-9]{4}$|^[A-HJ-NP-Z2-9]{16}$/;

/**
 * The cart's code box. Applied coupons live in the URL (?coupon=CODE or
 * ?coupon=CODE,SHOPCODE), so the cart's total shows them and the Checkout
 * link carries them on. One Peace Nursery coupon and one per shop can be
 * used together; the engine says why a code that doesn't fit was dropped.
 */
export function CouponInput({
  appliedCoupon,
  rejected,
  offers = [],
  buy,
}: {
  appliedCoupon?: string;
  /** Why the coupon in the URL didn't apply, if it didn't. */
  rejected?: string;
  /** Coupons this cart qualifies for, to apply with one tap. */
  offers?: CouponOffer[];
  /** "Buy now" or a visitor's cart: the lines being priced, kept in the URL. */
  buy?: string;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(rejected ?? null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const pathname = usePathname();

  const applied = (appliedCoupon ?? "").split(",").filter(Boolean);
  const go = (codes: string[]) => {
    const query = new URLSearchParams({ ...(buy ? { buy } : {}), ...(codes.length ? { coupon: codes.join(",") } : {}) });
    router.replace(query.size ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  function apply(raw: string) {
    const trimmed = raw.trim().toUpperCase();
    if (!trimmed) return;
    if (applied.includes(trimmed)) {
      setError("That code is already applied.");
      return;
    }
    setError(null);
    if (GIFT_CARD.test(trimmed.replace(/\s+/g, ""))) {
      setError("That's a gift card. Use it at checkout, under Payment.");
      return;
    }
    startTransition(async () => {
      try {
        const next = [...applied, trimmed];
        const result = await applyCoupon(next.join(","), buy);
        const dropped = result?.rejectedRules.find((r) => r.ruleType === "COUPON_RULE" && r.ruleName === `Coupon ${trimmed}`);
        if (result && result.couponDiscount > 0 && !dropped) {
          setCode("");
          go(next);
        } else {
          setError(dropped?.reason ?? "That code doesn't work on this cart.");
        }
      } catch (e) {
        setError(errorText(e, "Could not check that code"));
      }
    });
  }

  return (
    <div className="space-y-3">
      {applied.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Applied coupons">
          {applied.map((c) => (
            <li
              key={c}
              className="flex items-center gap-1.5 rounded-full border border-pn-green-700/30 bg-pn-sage-100 py-0.5 pl-3 pr-1 text-sm"
            >
              <Tag className="size-3.5 text-pn-green-700" aria-hidden />
              <span className="font-mono font-semibold">{c}</span>
              <Button
                variant="ghost"
                size="icon-sm"
                className="rounded-full"
                onClick={() => go(applied.filter((x) => x !== c))}
                aria-label={`Remove coupon ${c}`}
              >
                <X className="size-3.5" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {offers.length > 0 && applied.length === 0 && (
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
          placeholder={applied.length ? "Add a shop's coupon" : "Coupon code"}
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
