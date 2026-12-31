"use client";

import { useState, useTransition } from "react";
import { Gift, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { checkGiftCard } from "@/lib/actions/gift-cards";
import { ButtonSpinner } from "@/components/ui/loaders";
import { errorText } from "@/lib/user-error";

export interface AppliedGiftCard {
  code: string;
  balance: number;
}

/**
 * Apply a gift card at checkout.
 *
 * The card is validated here only so the customer gets immediate feedback —
 * createOrder re-resolves the code and the amount server-side, so what is
 * shown here can never grant more than the card actually holds.
 */
export function GiftCardInput({
  applied,
  onChange,
  disabled,
}: {
  applied: AppliedGiftCard | null;
  onChange: (card: AppliedGiftCard | null) => void;
  disabled?: boolean;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function apply() {
    const trimmed = code.trim();
    if (!trimmed) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await checkGiftCard(trimmed);
        if (!result.valid || !result.code) {
          setError(result.error ?? "That gift card can't be used.");
          return;
        }
        onChange({ code: result.code, balance: result.balance ?? 0 });
        setCode("");
      } catch (e) {
        setError(errorText(e, "Could not check that card"));
      }
    });
  }

  if (applied) {
    return (
      <Card>
        <CardContent className="flex items-center gap-3 p-4">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
            <Gift className="size-4 text-primary" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-mono text-sm font-medium">{applied.code}</p>
            <p className="text-xs text-muted-foreground">
              ₹{applied.balance.toLocaleString("en-IN")} available
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => onChange(null)}
          >
            <X data-icon="inline-start" />
            Remove
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !pending) {
              e.preventDefault();
              apply();
            }
          }}
          placeholder="Gift card code"
          aria-label="Gift card code"
          // Same pairing as the coupon field: lg button, input matched to it.
          className="font-mono placeholder:font-sans"
        />
        <Button
          variant="outline"
          size="lg"
          onClick={apply}
          disabled={pending || disabled || !code.trim()}
          aria-busy={pending}
        >
          <ButtonSpinner pending={pending} />
          {pending ? "Checking…" : "Apply"}
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
