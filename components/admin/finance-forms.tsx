"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ButtonSpinner } from "@/components/ui/loaders";
import {
  adjustOutletBalance,
  declineWithdrawal,
  payWithdrawal,
  setCategoryCommission,
} from "@/lib/actions/finance";
import { WITHDRAWAL_METHODS } from "@/lib/constants";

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
        toast.error(error instanceof Error ? error.message : "Could not save");
      }
    });
  return { pending, save };
}

/** Credit (+) or charge (−) an outlet, with the reason kept in the audit log. */
export function AdjustForm({ outletId }: { outletId: string }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const { pending, save } = useSave();

  if (!open) {
    return (
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Adjust
      </Button>
    );
  }
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save(() => adjustOutletBalance({ outletId, amount: Number(amount), note }), "Ledger adjusted", () => {
          setOpen(false);
          setAmount("");
          setNote("");
        });
      }}
    >
      <Input
        aria-label="Amount in rupees, minus to charge the outlet"
        placeholder="₹ (− to charge)"
        inputMode="decimal"
        className="h-8 w-32"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        required
      />
      <Input
        aria-label="Reason"
        placeholder="Reason, e.g. cash paid in"
        className="h-8 w-56"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        required
      />
      <Button type="submit" size="sm" disabled={pending || !Number(amount) || !note.trim()}>
        <ButtonSpinner pending={pending} />
        Save
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
        Back
      </Button>
    </form>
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
      <Button type="submit" size="sm" variant="outline" disabled={pending || next === percent || Number.isNaN(next)}>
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

  if (open === null) {
    return (
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" onClick={() => setOpen("pay")}>
          Mark paid
        </Button>
        <Button size="sm" variant="outline" onClick={() => setOpen("reject")}>
          Reject
        </Button>
      </div>
    );
  }

  if (open === "reject") {
    return (
      <form
        className="flex flex-wrap items-end justify-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save(() => declineWithdrawal({ requestId, reason }), "Request rejected", () => setOpen(null));
        }}
      >
        <Input
          aria-label="Why it's rejected (the outlet sees this)"
          placeholder="Reason the outlet will see"
          className="h-8 w-64"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
        />
        <Button type="submit" size="sm" variant="destructive" disabled={pending || !reason.trim()}>
          <ButtonSpinner pending={pending} />
          Reject
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(null)}>
          Back
        </Button>
      </form>
    );
  }

  return (
    <form
      className="flex flex-wrap items-end justify-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save(
          () => payWithdrawal({ requestId, method, reference, note }),
          `${amountLabel} recorded as paid`,
          () => setOpen(null)
        );
      }}
    >
      <select
        aria-label="How it was paid"
        className="h-8 rounded-md border bg-transparent px-2 text-sm"
        value={method}
        onChange={(e) => setMethod(e.target.value as keyof typeof WITHDRAWAL_METHODS)}
      >
        {Object.entries(WITHDRAWAL_METHODS).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <Input
        aria-label="Reference"
        placeholder={method === "CASH" ? "Handed to whom, by whom" : "UTR / UPI reference"}
        className="h-8 w-48"
        value={reference}
        onChange={(e) => setReference(e.target.value)}
        required
      />
      <Input
        aria-label="Note (optional)"
        placeholder="Note (optional)"
        className="h-8 w-48"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <Button type="submit" size="sm" disabled={pending || !reference.trim()}>
        <ButtonSpinner pending={pending} />
        Paid {amountLabel}
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(null)}>
        Back
      </Button>
    </form>
  );
}
