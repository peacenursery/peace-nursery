"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adjustInventory } from "@/lib/actions/inventory";

export function AdjustStockDialog({
  variantId,
  fulfilmentLocationId,
  available,
  label,
}: {
  variantId: string;
  fulfilmentLocationId: string;
  available: number;
  label: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();

  function submit() {
    const adjustment = Number(delta);
    if (!Number.isInteger(adjustment) || adjustment === 0) {
      toast.error("Enter a non-zero whole number");
      return;
    }
    // A convenience pre-check only. `available` is whatever the page rendered
    // with, so it can be stale — the authority is adjustInventory's own
    // below-zero throw on the server, surfaced in the catch below. Never
    // treat this branch as the thing that protects stock integrity.
    if (available + adjustment < 0) {
      toast.error(`Cannot reduce below zero — only ${available} available`);
      return;
    }

    startTransition(async () => {
      try {
        await adjustInventory(variantId, fulfilmentLocationId, adjustment, reason);
        toast.success(`Stock adjusted by ${adjustment > 0 ? "+" : ""}${adjustment}`);
        setOpen(false);
        setDelta("");
        setReason("");
        // Pull fresh counts so a second adjustment on the same row is checked
        // against the new number rather than the one this dialog opened with.
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Adjustment failed");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm">Adjust</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adjust stock</DialogTitle>
          <DialogDescription>
            {label} — {available} available
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="delta">Adjustment</Label>
            <Input
              id="delta"
              inputMode="numeric"
              placeholder="e.g. 10 to add, -3 to remove"
              value={delta}
              onChange={(e) => setDelta(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="reason">Reason</Label>
            <Input
              id="reason"
              placeholder="Restock, damage, recount…"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={pending} aria-busy={pending}>
              <ButtonSpinner pending={pending} />
              {pending ? "Saving…" : "Apply"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
