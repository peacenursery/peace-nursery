"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cancelOrder } from "@/lib/actions/orders";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { ChoiceGroup } from "@/components/customer/choice-group";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { ButtonSpinner } from "@/components/ui/loaders";

const CANCEL_REASONS = [
  "Changed my mind",
  "Found a better price",
  "Ordered by mistake",
  "Delivery too slow",
  "Other",
];

interface CancelOrderDialogProps {
  orderId: string;
  trigger: React.ReactNode;
}

export function CancelOrderDialog({
  orderId,
  trigger,
}: CancelOrderDialogProps) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleCancel() {
    if (!reason) {
      toast.error("Please select a reason");
      return;
    }

    const fullReason = details ? `${reason}: ${details}` : reason;

    startTransition(async () => {
      try {
        await cancelOrder(orderId, fullReason);
        toast.success("Order cancelled successfully");
        setOpen(false);
        router.refresh();
      } catch {
        toast.error("Failed to cancel order. Please try again.");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<>{trigger}</>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel Order</DialogTitle>
          <DialogDescription>
            Are you sure you want to cancel this order? This action cannot be
            undone.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <ChoiceGroup
            label="Reason for cancellation"
            options={CANCEL_REASONS.map((r) => ({ value: r, label: r }))}
            value={reason}
            onChange={setReason}
          />

          <div className="space-y-2">
            <Label>Additional details (optional)</Label>
            <Textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Tell us more…"
              rows={3}
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={isPending}
          >
            Keep Order
          </Button>
          <Button
            variant="destructive"
            onClick={handleCancel}
            disabled={isPending || !reason}
            aria-busy={isPending}
          >
            <ButtonSpinner pending={isPending} />
            {isPending ? "Cancelling…" : "Cancel Order"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
