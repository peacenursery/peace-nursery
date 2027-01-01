"use client";

import { useState } from "react";
import { ChoiceGroup } from "@/components/customer/choice-group";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adjustInventory } from "@/lib/actions/inventory";
import { EditSheet } from "@/components/shared/edit-sheet";
import { UserError } from "@/lib/user-error";

export function AdjustStockDialog({
  variantId,
  outletId,
  available,
  label,
}: {
  variantId: string;
  outletId: string;
  available: number;
  label: string;
}) {
  const [way, setWay] = useState("add");
  const [count, setCount] = useState("");
  const [reason, setReason] = useState("");
  const n = Number(count) || 0;
  const after = available + (way === "add" ? n : -n);

  return (
    <EditSheet
      trigger={
        <Button variant="outline" className="h-11 md:h-8" aria-label={`Adjust stock of ${label}`}>
          Adjust
        </Button>
      }
      title="Adjust stock"
      description={label}
      dirty={!!(count || reason)}
      disabled={n === 0}
      reset={() => {
        setWay("add");
        setCount("");
        setReason("");
      }}
      label={n === 0 ? "Enter how many" : way === "add" ? `Add ${n}` : `Take off ${n}`}
      save={async () => {
        // The server checks this again against the live count.
        if (after < 0) throw new UserError(`Only ${available} free to sell, so you can't take off ${n}`);
        await adjustInventory(variantId, outletId, way === "add" ? n : -n, reason);
        return `${n} ${way === "add" ? "added" : "taken off"}. Now ${after} free to sell.`;
      }}
    >
      <ChoiceGroup
        label="What happened?"
        value={way}
        onChange={setWay}
        options={[
          { value: "add", label: "Stock came in" },
          { value: "take", label: "Stock went out" },
        ]}
      />
      <div className="space-y-2">
        <Label htmlFor={`adjust-${variantId}-${outletId}`}>How many</Label>
        <Input
          id={`adjust-${variantId}-${outletId}`}
          className="h-12 text-lg font-semibold tabular-nums"
          inputMode="numeric"
          autoComplete="off"
          value={count}
          onChange={(e) => setCount(e.target.value.replace(/\D/g, ""))}
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`adjust-why-${variantId}-${outletId}`}>Why</Label>
        <Input
          id={`adjust-why-${variantId}-${outletId}`}
          className="h-12"
          placeholder="Restock, damage, recount…"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>
      <dl className="space-y-2 rounded-2xl bg-pn-sage-50 p-4 text-sm tabular-nums" aria-live="polite">
        <div className="flex justify-between">
          <dt className="text-pn-neutral-650">Free to sell now</dt>
          <dd>{available}</dd>
        </div>
        <div className="flex justify-between border-t border-pn-neutral-300 pt-2 text-base font-semibold">
          <dt>After this</dt>
          <dd>{n === 0 ? "—" : after}</dd>
        </div>
      </dl>
    </EditSheet>
  );
}
