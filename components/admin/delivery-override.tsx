"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ButtonSpinner } from "@/components/ui/loaders";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cancelDeliveryAndRefund, reassignDelivery } from "@/lib/actions/deliveries";

/**
 * Give a delivery to an outlet, or cancel and refund it. Both need a reason,
 * which is audited; the outlet list is the ones that reach the address.
 */
export function DeliveryOverride({
  deliveryId,
  outlets,
  canReassign,
  canCancel,
}: {
  deliveryId: string;
  outlets: Array<{ id: string; label: string }>;
  canReassign: boolean;
  canCancel: boolean;
}) {
  const [mode, setMode] = useState<"assign" | "cancel" | null>(null);
  const [outletId, setOutletId] = useState(outlets[0]?.id ?? "");
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function submit() {
    startTransition(async () => {
      try {
        if (mode === "assign") await reassignDelivery({ deliveryId, outletId, reason });
        else await cancelDeliveryAndRefund({ deliveryId, reason });
        toast.success(mode === "assign" ? "Offered to the outlet" : "Cancelled and refunded");
        setMode(null);
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not save");
      }
    });
  }

  if (!mode) {
    return (
      <div className="flex flex-wrap gap-2">
        {canReassign && outlets.length > 0 && (
          <Button size="sm" onClick={() => setMode("assign")}>
            Give to an outlet
          </Button>
        )}
        {canCancel && (
          <Button size="sm" variant="outline" onClick={() => setMode("cancel")}>
            Cancel and refund
          </Button>
        )}
      </div>
    );
  }

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {mode === "assign" && (
        <Select
          items={Object.fromEntries(outlets.map((o) => [o.id, o.label]))}
          value={outletId}
          onValueChange={(v) => v && setOutletId(v)}
        >
          <SelectTrigger aria-label="Outlet" className="w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {outlets.map((o) => (
              <SelectItem key={o.id} value={o.id}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <Input
        aria-label="Reason"
        placeholder="Reason (kept in the audit log)"
        className="w-64"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        required
      />
      <Button
        type="submit"
        size="sm"
        variant={mode === "cancel" ? "destructive" : "default"}
        disabled={pending || !reason.trim()}
      >
        <ButtonSpinner pending={pending} />
        {mode === "assign" ? "Offer it" : "Cancel and refund"}
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setMode(null)}>
        Back
      </Button>
    </form>
  );
}
