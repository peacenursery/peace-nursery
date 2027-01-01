"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Banknote } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { SideSheet } from "@/components/shared/side-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ButtonSpinner } from "@/components/ui/loaders";
import { cancelOutletWithdrawal, requestOutletWithdrawal } from "@/lib/actions/outlet-wallet";
import { errorText } from "@/lib/user-error";

type Way = "SAVED" | "UPI" | "BANK" | "CASH";
const inr = (rupees: number) => `₹${rupees.toLocaleString("en-IN")}`;

/**
 * Ask Peace Nursery to pay out part or all of what's free: how much, and
 * where. Bank and UPI details get their own fields and are checked for shape,
 * so a typo is caught here and not after money is sent.
 */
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
  const start = { way: (savedDetails ? "SAVED" : "UPI") as Way, amount: String(withdrawableRupees), upi: "", name: "", account: "", again: "", ifsc: "", cash: "", note: "" };
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(start);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const set = (patch: Partial<typeof start>) => setF((v) => ({ ...v, ...patch }));

  const value = Number(f.amount);
  const problems = {
    amount:
      !(value >= minRupees) ? `Ask for at least ${inr(minRupees)}` : value > withdrawableRupees ? `You can take out up to ${inr(withdrawableRupees)}` : null,
    upi: f.way === "UPI" && !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(f.upi.trim()) ? "A UPI ID looks like name@bank" : null,
    name: f.way === "BANK" && !f.name.trim() ? "Whose account is it?" : null,
    account: f.way === "BANK" && !/^\d{9,18}$/.test(f.account) ? "Account numbers are 9 to 18 digits" : null,
    again: f.way === "BANK" && f.account !== f.again ? "The two account numbers don't match" : null,
    ifsc: f.way === "BANK" && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(f.ifsc) ? "An IFSC looks like SBIN0001234" : null,
    cash: f.way === "CASH" && !f.cash.trim() ? "Say who will collect it, and where" : null,
  };
  const ok = Object.values(problems).every((p) => !p);
  const details =
    f.way === "SAVED"
      ? (savedDetails ?? "")
      : f.way === "UPI"
        ? `UPI: ${f.upi.trim()}`
        : f.way === "BANK"
          ? `Bank: ${f.name.trim()}, account ${f.account}, IFSC ${f.ifsc}`
          : `Cash: ${f.cash.trim()}`;
  const dirty = JSON.stringify(f) !== JSON.stringify(start);

  const field = (key: keyof typeof problems, label: string, props: React.ComponentProps<typeof Input>) => (
    <div className="space-y-2">
      <Label htmlFor={`wd-${key}`}>{label}</Label>
      <Input
        id={`wd-${key}`}
        aria-required="true"
        className="h-12"
        autoComplete="off"
        value={f[key]}
        aria-invalid={tried && !!problems[key]}
        aria-describedby={tried && problems[key] ? `wd-${key}-err` : undefined}
        {...props}
      />
      {tried && problems[key] && (
        <p id={`wd-${key}-err`} className="text-sm font-medium text-destructive">
          {problems[key]}
        </p>
      )}
    </div>
  );

  return (
    <SideSheet
      open={open}
      dirty={dirty}
      busy={pending}
      onOpenChange={(next) => {
        setOpen(next);
        setF(start);
        setError(null);
        setTried(false);
      }}
      trigger={
        <Button size="lg" className="h-13 w-full rounded-[0.875rem] bg-pn-green-900 px-7 font-bold hover:bg-pn-green-700 sm:w-auto">
          <Banknote data-icon="inline-start" aria-hidden />
          Withdraw money
        </Button>
      }
      title="Withdraw money"
      description={`${inr(withdrawableRupees)} is free to take out. Peace Nursery checks the request, then pays you.`}
    >
      <form
        noValidate
        className="flex flex-1 flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          setError(null);
          if (!ok) return;
          startTransition(async () => {
            try {
              await requestOutletWithdrawal(slug, { amount: value, payoutDetails: details, note: f.note });
              toast.success(`${inr(value)} asked for. You'll be told when it's approved and paid.`);
              setOpen(false);
              setF(start);
              setTried(false);
              router.refresh();
            } catch (err) {
              setError(errorText(err, "Could not send the request. Nothing was changed."));
            }
          });
        }}
      >
        <div>
          {field("amount", "How much? (₹)", {
            inputMode: "decimal",
            className: "h-14 text-2xl font-bold tabular-nums",
            onChange: (e) => set({ amount: e.target.value.replace(/[^\d.]/g, "") }),
          })}
          {Number(f.amount) !== withdrawableRupees && (
            <Button variant="ghost" className="mt-1 h-11 md:h-9" onClick={() => set({ amount: String(withdrawableRupees) })}>
              Take out all {inr(withdrawableRupees)}
            </Button>
          )}
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-semibold">Where should it go?</legend>
          {(
            [
              ...(savedDetails ? ([["SAVED", "Same as last time", savedDetails]] as const) : []),
              ["UPI", "UPI", null],
              ["BANK", "Bank account", null],
              ["CASH", "Cash", null],
            ] as const
          ).map(([way, label, hint]) => (
            <label
              key={way}
              className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl border border-pn-neutral-300 px-3 py-2.5 transition-colors has-checked:border-pn-green-600 has-checked:bg-pn-green-50 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
            >
              <input type="radio" name="wd-way" checked={f.way === way} onChange={() => set({ way })} className="mt-1 accent-pn-green-600" />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{label}</span>
                {hint && <span className="block text-sm [overflow-wrap:anywhere] text-pn-neutral-650">{hint}</span>}
              </span>
            </label>
          ))}
        </fieldset>

        {f.way === "UPI" && field("upi", "UPI ID", { placeholder: "name@bank", onChange: (e) => set({ upi: e.target.value }) })}
        {f.way === "BANK" && (
          <>
            {field("name", "Name on the account", { maxLength: 80, onChange: (e) => set({ name: e.target.value }) })}
            {field("account", "Account number", { inputMode: "numeric", onChange: (e) => set({ account: e.target.value.replace(/\D/g, "") }) })}
            {field("again", "Account number again", { inputMode: "numeric", onChange: (e) => set({ again: e.target.value.replace(/\D/g, "") }) })}
            {field("ifsc", "IFSC", { maxLength: 11, onChange: (e) => set({ ifsc: e.target.value.toUpperCase().trim() }) })}
          </>
        )}
        {f.way === "CASH" &&
          field("cash", "Who collects it, and where?", { maxLength: 200, placeholder: "Ravi, at the Hazaribag shop", onChange: (e) => set({ cash: e.target.value }) })}

        <div className="space-y-2">
          <Label htmlFor="wd-note">Note to Peace Nursery (optional)</Label>
          <Input id="wd-note" className="h-12" maxLength={300} value={f.note} onChange={(e) => set({ note: e.target.value })} />
        </div>
        {error && (
          <p role="alert" className="rounded-xl bg-pn-danger-tint px-4 py-3 text-sm font-medium text-pn-danger-ink">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="mt-auto h-12" disabled={pending} aria-busy={pending}>
          <ButtonSpinner pending={pending} />
          {problems.amount ? "Ask for the money" : `Ask for ${inr(value)}`}
        </Button>
      </form>
    </SideSheet>
  );
}

export function CancelWithdrawalButton({ slug, requestId, amount }: { slug: string; requestId: string; amount: string }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" className="h-11 md:h-9">
          Cancel request
        </Button>
      }
      title={`Cancel your request for ${amount}?`}
      confirm="Cancel the request"
      cancel="Keep it"
      destructive
      onConfirm={async () => {
        await cancelOutletWithdrawal(slug, requestId);
        toast.success(`Cancelled. ${amount} is free in your wallet again.`);
        router.refresh();
      }}
    >
      Nothing is paid. The money stays in your wallet and you can ask again any time.
    </ConfirmDialog>
  );
}
