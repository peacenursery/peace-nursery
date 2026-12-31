"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban, MoreHorizontal, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cancelDeliveryAndRefund, reassignDelivery } from "@/lib/actions/deliveries";
import { errorText } from "@/lib/user-error";

/**
 * Give a delivery to an outlet, or cancel and refund it. Both need a reason,
 * which is audited; the outlet list is the ones that reach the address. Each
 * opens a dialog; `compact` folds the two buttons into a "…" menu for a table
 * cell.
 */
export function DeliveryOverride({
  deliveryId,
  outlets,
  canReassign,
  canCancel,
  orderNumber,
  compact = false,
}: {
  deliveryId: string;
  outlets: Array<{ id: string; label: string }>;
  canReassign: boolean;
  canCancel: boolean;
  orderNumber?: string;
  compact?: boolean;
}) {
  const [mode, setMode] = useState<"assign" | "cancel" | null>(null);
  const [outletId, setOutletId] = useState(outlets[0]?.id ?? "");
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const showAssign = canReassign && outlets.length > 0;
  if (!showAssign && !canCancel) return null;

  function submit() {
    startTransition(async () => {
      try {
        if (mode === "assign") await reassignDelivery({ deliveryId, outletId, reason });
        else await cancelDeliveryAndRefund({ deliveryId, reason });
        toast.success(mode === "assign" ? "Offered to the outlet" : "Cancelled and refunded");
        setMode(null);
        setReason("");
        router.refresh();
      } catch (error) {
        toast.error(errorText(error, "Could not save"));
      }
    });
  }

  const of = orderNumber ? ` ${orderNumber}` : "";
  const id = `override-${deliveryId}`;

  return (
    <>
      {compact ? (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" />}>
            <MoreHorizontal aria-hidden />
            <span className="sr-only">Actions for delivery{of}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-max min-w-48">
            {showAssign && (
              <DropdownMenuItem onClick={() => setMode("assign")}>
                <Store />
                Give to an outlet…
              </DropdownMenuItem>
            )}
            {canCancel && (
              <DropdownMenuItem variant="destructive" onClick={() => setMode("cancel")}>
                <Ban />
                Cancel and refund…
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <div className="flex flex-wrap gap-2">
          {showAssign && (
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
      )}

      <Dialog open={mode !== null} onOpenChange={(open) => !open && setMode(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{mode === "cancel" ? `Cancel and refund${of}` : `Give${of} to an outlet`}</DialogTitle>
            <DialogDescription>
              {mode === "cancel"
                ? "The customer is refunded for this delivery's items. This can't be undone."
                : "The outlet is offered the delivery and has to accept it. Only outlets that reach the address are listed."}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            {mode === "assign" && (
              <div className="space-y-2">
                <Label htmlFor={`${id}-outlet`}>Outlet</Label>
                <Select
                  items={Object.fromEntries(outlets.map((o) => [o.id, o.label]))}
                  value={outletId}
                  onValueChange={(v) => v && setOutletId(v)}
                >
                  <SelectTrigger id={`${id}-outlet`} className="w-full">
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
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor={`${id}-reason`}>Reason</Label>
              <Input
                id={`${id}-reason`}
                placeholder="Kept in the audit log"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setMode(null)}>
                Back
              </Button>
              <Button
                type="submit"
                variant={mode === "cancel" ? "destructive" : "default"}
                disabled={pending || !reason.trim()}
              >
                <ButtonSpinner pending={pending} />
                {mode === "assign" ? "Offer it" : "Cancel and refund"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
