"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Truck } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { assignDelivery } from "@/lib/actions/orders";

/**
 * Assign someone to deliver an order.
 *
 * No rider accounts, no dispatch flow — just who is taking it out, so the
 * order carries that record and the customer can be told once it is on the
 * way.
 */
export function DeliveryAssignDialog({
  orderId,
  orderNumber,
  assignee,
  phone,
  notes,
}: {
  orderId: string;
  orderNumber: string;
  assignee: string | null;
  phone: string | null;
  notes: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(assignee ?? "");
  const [contact, setContact] = useState(phone ?? "");
  const [note, setNote] = useState(notes ?? "");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function save(clear = false) {
    startTransition(async () => {
      try {
        await assignDelivery(orderId, {
          assignee: clear ? null : name,
          phone: contact,
          notes: note,
        });
        toast.success(clear ? "Assignment cleared" : "Delivery assigned");
        setOpen(false);
        if (clear) {
          setName("");
          setContact("");
          setNote("");
        }
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not save");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            <Truck data-icon="inline-start" />
            {assignee ?? "Assign"}
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delivery assignment</DialogTitle>
          <DialogDescription>Order {orderNumber}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="assignee">Who is delivering</Label>
            <Input
              id="assignee"
              placeholder="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="assignee-phone">Contact number</Label>
            <Input
              id="assignee-phone"
              inputMode="tel"
              placeholder="Shared with the customer once out for delivery"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="assignee-notes">Notes (internal)</Label>
            <Textarea
              id="assignee-notes"
              rows={2}
              placeholder="Route, timing, anything the team should know"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <div className="flex justify-between gap-2">
            {assignee ? (
              <Button
                variant="ghost"
                onClick={() => save(true)}
                disabled={pending}
                className="text-muted-foreground"
              >
                Clear
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button
                onClick={() => save()}
                disabled={pending || !name.trim()}
                aria-busy={pending}
              >
                <ButtonSpinner pending={pending} />
                {pending ? "Saving…" : "Save"}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
