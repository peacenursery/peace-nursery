"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useCloseDialog } from "@/components/shared/action-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ButtonSpinner } from "@/components/ui/loaders";
import { cancelOutletWithdrawal, requestOutletWithdrawal } from "@/lib/actions/outlet-wallet";

/** Ask Peace Nursery to pay out part or all of what's withdrawable. */
export function WithdrawForm({
  slug,
  withdrawableRupees,
  minRupees,
  savedDetails,
}: {
  slug: string;
  withdrawableRupees: number;
  minRupees: number;
  savedDetails: string | null;
}) {
  const [amount, setAmount] = useState(String(Math.floor(withdrawableRupees)));
  const [details, setDetails] = useState(savedDetails ?? "");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const close = useCloseDialog();
  const value = Number(amount);
  const amountOk = value >= minRupees && value <= withdrawableRupees;
  const valid = amountOk && details.trim().length > 0;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          try {
            await requestOutletWithdrawal(slug, { amount: value, payoutDetails: details, note });
            toast.success("Request sent. Peace Nursery will pay you and record it here.");
            close?.();
            router.refresh();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not send the request");
          }
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <div className="space-y-1.5">
          <Label htmlFor="pn-withdraw-amount">Amount (₹)</Label>
          <Input
            id="pn-withdraw-amount"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
            required
          />
          <p className="text-xs text-muted-foreground">
            ₹{minRupees}–₹{withdrawableRupees.toLocaleString("en-IN")}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pn-withdraw-details">Where to pay you</Label>
          <Textarea
            id="pn-withdraw-details"
            rows={2}
            maxLength={300}
            placeholder="Bank: account name, number, IFSC — or a UPI id (name@bank). Or 'cash at the Hazaribagh office'."
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            required
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pn-withdraw-note">Note (optional)</Label>
        <Input id="pn-withdraw-note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <Button type="submit" className="h-11 md:h-8" disabled={pending || !valid} aria-busy={pending}>
        <ButtonSpinner pending={pending} />
        Request ₹{(amountOk ? value : 0).toLocaleString("en-IN")}
      </Button>
    </form>
  );
}

export function CancelWithdrawalButton({ slug, requestId }: { slug: string; requestId: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <Button
      variant="outline"
      className="h-11 md:h-8"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          try {
            await cancelOutletWithdrawal(slug, requestId);
            toast.success("Request cancelled");
            router.refresh();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not cancel");
          }
        })
      }
    >
      <ButtonSpinner pending={pending} />
      Cancel request
    </Button>
  );
}
