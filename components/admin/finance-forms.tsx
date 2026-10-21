"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ButtonSpinner } from "@/components/ui/loaders";
import {
  adjustOutletBalance,
  payOutletNow,
  setCategoryCommission,
  setOutletRouteAccount,
} from "@/lib/actions/finance";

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

/** The Razorpay Route linked account a partner is paid into. */
export function RouteAccountForm({ outletId, accountId }: { outletId: string; accountId: string | null }) {
  const [value, setValue] = useState(accountId ?? "");
  const { pending, save } = useSave();
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save(() => setOutletRouteAccount({ outletId, accountId: value.trim() || null }), "Account saved");
      }}
    >
      <Input
        aria-label="Razorpay linked account"
        placeholder="acc_…"
        className="h-8 w-44 font-mono text-xs"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <Button type="submit" size="sm" variant="outline" disabled={pending || value.trim() === (accountId ?? "")}>
        <ButtonSpinner pending={pending} />
        Save
      </Button>
    </form>
  );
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

export function PayNowButton({ outletId }: { outletId: string }) {
  const { pending, save } = useSave();
  return (
    <Button size="sm" disabled={pending} onClick={() => save(() => payOutletNow(outletId), "Payout attempted")}>
      <ButtonSpinner pending={pending} />
      Pay now
    </Button>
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
