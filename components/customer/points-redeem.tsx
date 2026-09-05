"use client";

import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  MIN_REDEEMABLE_POINTS,
  POINT_VALUE_PAISE,
} from "@/lib/constants";

/**
 * Spend Peace Points at checkout.
 *
 * Deliberately all-or-nothing rather than a free-text amount: the cap means
 * there is one sensible number to spend, and asking someone to choose between
 * 100 and 137 points is a decision with no upside. The parent owns the state
 * and re-quotes server-side — this control never computes a total itself.
 */
export function PointsRedeem({
  balance,
  maxRedeemable,
  applied,
  onChange,
  disabled,
}: {
  balance: number;
  maxRedeemable: number;
  applied: number;
  onChange: (points: number) => void;
  disabled?: boolean;
}) {
  if (balance <= 0) return null;

  const worth = (maxRedeemable * POINT_VALUE_PAISE) / 100;
  const canRedeem = maxRedeemable >= MIN_REDEEMABLE_POINTS;

  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <Sparkles className="size-4 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {balance} Peace Point{balance === 1 ? "" : "s"}
          </p>
          <p className="text-xs text-muted-foreground">
            {applied > 0
              ? `Using ${applied} — ₹${((applied * POINT_VALUE_PAISE) / 100).toLocaleString("en-IN")} off`
              : canRedeem
                ? `Use ${maxRedeemable} for ₹${worth.toLocaleString("en-IN")} off`
                : `Spend from ${MIN_REDEEMABLE_POINTS} points on a larger order`}
          </p>
        </div>
        {canRedeem &&
          (applied > 0 ? (
            <Button
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={() => onChange(0)}
            >
              Remove
            </Button>
          ) : (
            <Button
              size="sm"
              disabled={disabled}
              onClick={() => onChange(maxRedeemable)}
            >
              Apply
            </Button>
          ))}
      </CardContent>
    </Card>
  );
}
