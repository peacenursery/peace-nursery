"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  reviewChangeRequest,
  reviewListing,
  reviewOutletApplication,
  reviewOutletProduct,
  reviewShopCoupon,
} from "@/lib/actions/approvals";
import { CommissionFields } from "@/components/admin/commission-fields";
import { draftOf, termsOf } from "@/lib/commission";
import { errorText } from "@/lib/user-error";

const ACTIONS = {
  product: reviewOutletProduct,
  listing: reviewListing,
  request: reviewChangeRequest,
  coupon: reviewShopCoupon,
  application: reviewOutletApplication,
} as const;

/**
 * Approve, or reject with a reason. The reason goes to the outlet, so a
 * rejection without one is refused (the action enforces it too).
 *
 * With `offeredCommission`, approving accepts the outlet's offer as it is;
 * "Counter" opens percent / flat / min / max in a dialog to agree different
 * terms. Reject asks for the reason in a dialog too.
 */
export function ReviewDecision({
  kind,
  id,
  offeredCommission,
}: {
  kind: keyof typeof ACTIONS;
  id: string;
  /** The % the outlet offered; set for new outlet products and commission requests. */
  offeredCommission?: number | null;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [countering, setCountering] = useState(false);
  const [terms, setTerms] = useState(() => draftOf({ percent: offeredCommission ?? null }));
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function decide(approve: boolean, withTerms = false) {
    startTransition(async () => {
      try {
        const commission = approve && withTerms ? termsOf(terms) : null;
        await ACTIONS[kind](id, {
          approve,
          note: approve ? undefined : note,
          ...(commission ? { commission } : {}),
        });
        toast.success(approve ? "Approved" : "Sent back");
        setRejecting(false);
        setCountering(false);
        router.refresh();
      } catch (error) {
        toast.error(errorText(error, "Could not record the decision"));
      }
    });
  }

  const commissionReview = offeredCommission !== undefined;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" disabled={pending} onClick={() => decide(true)}>
        {pending && !rejecting && !countering ? <ButtonSpinner pending /> : <Check data-icon="inline-start" />}
        {commissionReview && offeredCommission != null ? `Approve at ${offeredCommission}%` : "Approve"}
      </Button>

      {commissionReview && (
        <Dialog open={countering} onOpenChange={setCountering}>
          <DialogTrigger render={<Button size="sm" variant="outline" disabled={pending}>Counter</Button>} />
          <DialogContent className="sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>Counter with other terms</DialogTitle>
              <DialogDescription>
                They offered {offeredCommission == null ? "no commission" : `${offeredCommission}%`}. Set what Peace Nursery keeps per unit; approving
                agrees these terms and they&apos;re told.
              </DialogDescription>
            </DialogHeader>
            <CommissionFields value={terms} onChange={setTerms} idPrefix={`review-${id}`} />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setCountering(false)}>
                Cancel
              </Button>
              <Button disabled={pending || !terms.percent} onClick={() => decide(true, true)}>
                <ButtonSpinner pending={pending} />
                Approve with these terms
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      <Dialog open={rejecting} onOpenChange={setRejecting}>
        <DialogTrigger
          render={
            <Button size="sm" variant="outline" disabled={pending}>
              <X data-icon="inline-start" />
              Reject
            </Button>
          }
        />
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject</DialogTitle>
            <DialogDescription>They read this reason, so say what to fix.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor={`reject-${id}`}>What should they fix?</Label>
            <Textarea id={`reject-${id}`} value={note} rows={3} maxLength={500} onChange={(e) => setNote(e.target.value)} autoFocus />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRejecting(false)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={pending || !note.trim()} onClick={() => decide(false)}>
              <ButtonSpinner pending={pending} />
              Reject
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
