"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  adjustOutletBalance,
  declineWithdrawal,
  payWithdrawal,
  setCategoryCommission,
} from "@/lib/actions/finance";
import { WITHDRAWAL_METHODS } from "@/lib/constants";
import { errorText } from "@/lib/user-error";

function useSave() {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const save = (task: () => Promise<unknown>, done: string, after?: () => void) =>
    startTransition(async () => {
      try {
        await task();
        toast.success(done);
        after?.();
        router.refresh();
      } catch (error) {
        toast.error(errorText(error, "Could not save"));
      }
    });
  return { pending, save };
}

/** Credit (+) or charge (−) an outlet, with the reason kept in the audit log. */
export function AdjustForm({
  outletId,
  outletName,
  balanceLabel,
}: {
  outletId: string;
  outletName: string;
  balanceLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [direction, setDirection] = useState<"" | "add" | "take">("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const { pending, save } = useSave();
  const rupees = Math.abs(Number(amount));
  const id = `adjust-${outletId}`;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant="outline">Adjust</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adjust {outletName}&apos;s wallet</DialogTitle>
          <DialogDescription>Balance now {balanceLabel}. The reason is kept in the audit log.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const signed = direction === "take" ? -rupees : rupees;
            save(() => adjustOutletBalance({ outletId, amount: signed, note }), "Ledger adjusted", () => {
              setOpen(false);
              setDirection("");
              setAmount("");
              setNote("");
            });
          }}
        >
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Direction</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  ["add", "Add to wallet", "We owe them more"],
                  ["take", "Take from wallet", "They owe us"],
                ] as const
              ).map(([value, label, hint]) => (
                <label
                  key={value}
                  className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-pn-neutral-200 p-3 has-checked:border-pn-green-600 has-checked:bg-pn-sage-50"
                >
                  <input
                    type="radio"
                    name={`${id}-direction`}
                    value={value}
                    checked={direction === value}
                    onChange={() => setDirection(value)}
                    className="mt-0.5 accent-pn-green-600"
                    required
                  />
                  <span>
                    <span className="block text-sm font-medium">{label}</span>
                    <span className="block text-xs text-pn-neutral-650">{hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="space-y-2">
            <Label htmlFor={`${id}-amount`}>Amount (₹)</Label>
            <Input
              id={`${id}-amount`}
              placeholder="e.g. 250"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-note`}>Reason</Label>
            <Input
              id={`${id}-note`}
              placeholder={direction === "take" ? "e.g. damaged plant charge" : "e.g. cash they paid back"}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || !direction || !rupees || !note.trim()}>
              <ButtonSpinner pending={pending} />
              {direction === "take" ? `Take ₹${rupees || 0}` : direction === "add" ? `Add ₹${rupees || 0}` : "Save"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Commission percent on outlet products in one platform category; blank is the default. */
export function CommissionInput({
  categoryId,
  percent,
  fallback,
}: {
  categoryId: string;
  percent: number | null;
  fallback: number;
}) {
  const [value, setValue] = useState(percent === null ? "" : String(percent));
  const { pending, save } = useSave();
  const next = value.trim() === "" ? null : Number(value);
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save(() => setCategoryCommission({ categoryId, percent: next }), "Commission saved");
      }}
    >
      <Input
        aria-label="Commission percent"
        placeholder={`${fallback} (default)`}
        inputMode="decimal"
        className="h-8 w-28"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <Button type="submit" variant="outline" disabled={pending || next === percent || Number.isNaN(next)}>
        <ButtonSpinner pending={pending} />
        Save
      </Button>
    </form>
  );
}

/**
 * Record a partner's withdrawal as paid. Peace Nursery pays it outside the
 * app — cash, bank transfer or UPI — and this is the record: how, the
 * reference, and a note. It writes the wallet debit and an audit entry.
 */
export function PayWithdrawalForm({ requestId, amountLabel }: { requestId: string; amountLabel: string }) {
  const [open, setOpen] = useState<"pay" | "reject" | null>(null);
  const [method, setMethod] = useState<keyof typeof WITHDRAWAL_METHODS>("BANK_TRANSFER");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const { pending, save } = useSave();
  const toggle = (which: "pay" | "reject") => (next: boolean) => setOpen(next ? which : null);

  return (
    <div className="flex flex-wrap justify-end gap-2">
      <Dialog open={open === "pay"} onOpenChange={toggle("pay")}>
        <DialogTrigger render={<Button size="sm">Mark paid</Button>} />
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record {amountLabel} as paid</DialogTitle>
            <DialogDescription>Pay it outside the app first. This takes it off their wallet and is audited.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              save(() => payWithdrawal({ requestId, method, reference, note }), `${amountLabel} recorded as paid`, () => setOpen(null));
            }}
          >
            <div className="space-y-1.5">
              <Label>How it was paid</Label>
              <Select items={WITHDRAWAL_METHODS} value={method} onValueChange={(v) => v && setMethod(v as keyof typeof WITHDRAWAL_METHODS)}>
                <SelectTrigger aria-label="How it was paid" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(WITHDRAWAL_METHODS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`ref-${requestId}`}>Reference</Label>
              <Input
                id={`ref-${requestId}`}
                placeholder={method === "CASH" ? "Handed to whom, by whom" : "UTR / UPI reference"}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`paynote-${requestId}`}>Note (optional)</Label>
              <Input id={`paynote-${requestId}`} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending || !reference.trim()}>
                <ButtonSpinner pending={pending} />
                Paid {amountLabel}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={open === "reject"} onOpenChange={toggle("reject")}>
        <DialogTrigger render={<Button size="sm" variant="outline">Reject</Button>} />
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject this withdrawal?</DialogTitle>
            <DialogDescription>The {amountLabel} stays in their wallet. The outlet sees your reason.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              save(() => declineWithdrawal({ requestId, reason }), "Request rejected", () => setOpen(null));
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor={`decline-${requestId}`}>Reason</Label>
              <Input id={`decline-${requestId}`} value={reason} onChange={(e) => setReason(e.target.value)} required />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={pending || !reason.trim()}>
                <ButtonSpinner pending={pending} />
                Reject
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
