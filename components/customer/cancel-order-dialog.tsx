"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { cancelMyDelivery, cancelOrder } from "@/lib/actions/orders";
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
import { errorText } from "@/lib/user-error";

const CANCEL_REASONS = [
  "Changed my mind",
  "Found a better price",
  "Ordered by mistake",
  "Delivery too slow",
  "Other",
];

interface CancelOrderDialogProps {
  orderId: string;
  /** Cancel just this delivery of a split order. */
  deliveryId?: string;
  label: string;
  /** A text link inside a delivery, instead of a full button. */
  link?: boolean;
}

export function CancelOrderDialog({
  orderId,
  deliveryId,
  label,
  link,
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
        if (deliveryId) await cancelMyDelivery(orderId, deliveryId, fullReason);
        else await cancelOrder(orderId, fullReason);
        toast.success(deliveryId ? "Delivery cancelled" : "Order cancelled");
        setOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(errorText(error, "Couldn't cancel. Please try again."));
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {link ? (
        <DialogTrigger className="text-pn-danger underline">{label}</DialogTrigger>
      ) : (
        <DialogTrigger render={<Button variant="destructive" size="lg" />}>
          <AlertTriangle data-icon="inline-start" aria-hidden />
          {label}
        </DialogTrigger>
      )}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{deliveryId ? "Cancel this delivery" : "Cancel order"}</DialogTitle>
          <DialogDescription>
            {deliveryId
              ? "Only this parcel is cancelled; the rest of your order carries on. Anything you paid for it comes back to you."
              : "Anything you paid comes back to you. This can't be undone."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <ChoiceGroup
            required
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
            {isPending ? "Cancelling…" : deliveryId ? "Cancel delivery" : "Cancel order"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
