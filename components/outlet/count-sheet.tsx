"use client";

import { useState } from "react";
import { EditSheet } from "@/components/shared/edit-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { setOutletStock } from "@/lib/actions/outlet";

/** Count one size on the shelf, from wherever it's listed as running low. */
export function CountSheet({ slug, variantId, label, available, held }: { slug: string; variantId: string; label: string; available: number; held: number }) {
  const now = String(available + held);
  const [count, setCount] = useState(now);
  return (
    <EditSheet
      trigger={
        <Button variant="outline" className="h-11 rounded-xl px-4 font-bold" aria-label={`Count ${label}`}>
          Count
        </Button>
      }
      title="Count the shelf"
      description={label}
      dirty={count !== now}
      reset={() => setCount(now)}
      disabled={count === ""}
      label={count === "" ? "Save count" : `Save count: ${count}`}
      save={async () => {
        const r = await setOutletStock(slug, variantId, Number(count), available);
        return r.short ? `Saved. ${r.short} short of what's held for orders.` : "Count saved";
      }}
    >
      <div className="space-y-2">
        <Label htmlFor={`count-${variantId}`}>How many are on the shelf now?</Label>
        <Input
          id={`count-${variantId}`}
          aria-required="true"
          inputMode="numeric"
          autoFocus
          autoComplete="off"
          value={count}
          onChange={(e) => setCount(e.target.value.replace(/\D/g, "").slice(0, 6))}
          onFocus={(e) => e.target.select()}
          className="h-16 text-center text-3xl font-bold tabular-nums md:h-16 md:text-3xl"
          aria-describedby={`count-${variantId}-help`}
        />
        <p id={`count-${variantId}-help`} className="text-sm text-muted-foreground">
          We had {now}{held > 0 ? `, with ${held} held for orders. Count those too` : ""}. The rest goes on sale.
        </p>
      </div>
    </EditSheet>
  );
}
