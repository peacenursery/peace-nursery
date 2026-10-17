"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { reviewChangeRequest, reviewListing, reviewOutletProduct } from "@/lib/actions/approvals";

const ACTIONS = {
  product: reviewOutletProduct,
  listing: reviewListing,
  request: reviewChangeRequest,
} as const;

/**
 * Approve, or reject with a reason. The reason goes to the outlet, so a
 * rejection without one is refused (the action enforces it too).
 */
export function ReviewDecision({ kind, id }: { kind: keyof typeof ACTIONS; id: string }) {
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function decide(approve: boolean) {
    startTransition(async () => {
      try {
        await ACTIONS[kind](id, { approve, note: approve ? undefined : note });
        toast.success(approve ? "Approved" : "Sent back");
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not record the decision");
      }
    });
  }

  if (rejecting) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Why it was rejected"
          placeholder="What should they fix?"
          className="w-72"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          autoFocus
        />
        <Button size="sm" variant="destructive" disabled={pending || !note.trim()} onClick={() => decide(false)}>
          <ButtonSpinner pending={pending} />
          Reject
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>
          Cancel
        </Button>
      </div>
    );
  }

  return (
    <div className="flex gap-2">
      <Button size="sm" disabled={pending} onClick={() => decide(true)}>
        {pending ? <ButtonSpinner pending /> : <Check data-icon="inline-start" />}
        Approve
      </Button>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => setRejecting(true)}>
        <X data-icon="inline-start" />
        Reject
      </Button>
    </div>
  );
}
