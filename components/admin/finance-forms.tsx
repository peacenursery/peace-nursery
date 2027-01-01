"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Check, Copy } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ButtonSpinner } from "@/components/ui/loaders";
import { SideSheet } from "@/components/shared/side-sheet";
import { EditSheet } from "@/components/shared/edit-sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  adjustOutletBalance,
  agreeWithdrawal,
  declineWithdrawal,
  payWithdrawal,
  setCategoryCommission,
} from "@/lib/actions/finance";
import { WITHDRAWAL_METHODS } from "@/lib/constants";
import { formatINR } from "@/lib/commerce/money";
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

/** Why a balance is changed by hand. "Something else" needs the note to say it. */
const REASONS = {
  add: ["They paid cash back to us", "Goodwill", "We charged them wrongly", "Something else"],
  take: ["Damaged or wrong plant", "Cash they still owe", "We paid them too much", "Something else"],
} as const;

const inr = (paise: number) => formatINR(Math.abs(paise));
const owes = (paise: number) => (paise < 0 ? `They owe ${inr(paise)}` : inr(paise));

/**
 * Add to a shop's balance or take from it: which way, how much, why — and
 * what the balance becomes, before anything is saved. It writes a new ledger
 * entry; nothing is ever edited, so a mistake is put right with another one.
 */
export function AdjustForm({ outletId, outletName, balance }: { outletId: string; outletName: string; balance: number }) {
  const [open, setOpen] = useState(false);
  const [direction, setDirection] = useState<"add" | "take">("add");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const id = `adjust-${outletId}`;
  const paise = Math.round(Number(amount) * 100);
  const valid = Number.isFinite(paise) && paise > 0;
  const after = balance + (direction === "take" ? -paise : paise);
  const needsNote = reason === "Something else";
  const ready = valid && reason && (!needsNote || note.trim());
  const dirty = !!(amount || reason || note);

  return (
    <SideSheet
      open={open}
      dirty={dirty}
      busy={pending}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) return;
        setAmount("");
        setReason("");
        setNote("");
        setError(null);
      }}
      trigger={
        <Button variant="outline" className="h-11 md:h-9" aria-label={`Change ${outletName}'s balance`}>
          Change balance
        </Button>
      }
      title={`Change ${outletName}'s balance`}
      description="The shop is told, and sees your reason in its ledger."
    >
        <form
          className="flex flex-1 flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            startTransition(async () => {
              try {
                await adjustOutletBalance({
                  outletId,
                  amount: (direction === "take" ? -paise : paise) / 100,
                  note: needsNote ? note.trim() : note.trim() ? `${reason}: ${note.trim()}` : reason,
                });
                toast.success(`${inr(paise)} ${direction === "take" ? "taken off" : "added"}. Balance: ${owes(after)}`);
                setAmount("");
                setReason("");
                setNote("");
                setOpen(false);
                router.refresh();
              } catch (e) {
                setError(errorText(e, "Could not save. Nothing was changed."));
              }
            });
          }}
        >
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="mb-2 text-sm font-semibold">What do you want to do?</legend>
            {(
              [
                ["add", "Add money", "We owe them more"],
                ["take", "Take money off", "They owe us more"],
              ] as const
            ).map(([value, label, hint]) => (
              <Choice
                key={value}
                name={`${id}-direction`}
                checked={direction === value}
                onChange={() => {
                  setDirection(value);
                  setReason("");
                }}
                label={label}
                hint={hint}
              />
            ))}
          </fieldset>
          <div className="space-y-2">
            <Label htmlFor={`${id}-amount`}>Amount (₹)</Label>
            <Input
              id={`${id}-amount`}
              inputMode="decimal"
              autoComplete="off"
              className="h-12 text-lg font-semibold tabular-nums"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
              required
            />
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">Why?</legend>
            {REASONS[direction].map((r) => (
              <Choice key={r} name={`${id}-reason`} checked={reason === r} onChange={() => setReason(r)} label={r} />
            ))}
          </fieldset>
          <div className="space-y-2">
            <Label htmlFor={`${id}-note`}>{needsNote ? "What was it for?" : "Anything to add (optional)"}</Label>
            <Textarea id={`${id}-note`} rows={2} maxLength={240} value={note} onChange={(e) => setNote(e.target.value)} required={needsNote} />
          </div>
          <dl className="mt-auto space-y-2 rounded-2xl bg-pn-sage-50 p-4 text-sm" aria-live="polite">
            <Line label="Balance now" value={owes(balance)} />
            <Line label={direction === "take" ? "Taking off" : "Adding"} value={valid ? `${direction === "take" ? "−" : "+"}${inr(paise)}` : "—"} />
            <Line label="Balance after" value={valid ? owes(after) : "—"} strong />
          </dl>
          {error && <FormError>{error}</FormError>}
          <Button type="submit" size="lg" className="h-12" disabled={pending || !ready} aria-busy={pending}>
            <ButtonSpinner pending={pending} />
            {valid ? `${direction === "take" ? "Take off" : "Add"} ${inr(paise)}` : direction === "take" ? "Take off" : "Add"}
          </Button>
        </form>
    </SideSheet>
  );
}

function Choice({ name, checked, onChange, label, hint }: { name: string; checked: boolean; onChange: () => void; label: string; hint?: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl border border-pn-neutral-300 px-3 py-2.5 transition-colors has-checked:border-pn-green-600 has-checked:bg-pn-green-50 has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
      <input type="radio" name={name} checked={checked} onChange={onChange} className="mt-1 accent-pn-green-600" required />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-xs text-pn-neutral-650">{hint}</span>}
      </span>
    </label>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? "border-t border-pn-neutral-300 pt-2 text-base font-semibold" : ""}`}>
      <dt className={strong ? "" : "text-pn-neutral-650"}>{label}</dt>
      <dd className="text-right tabular-nums">{value}</dd>
    </div>
  );
}

const FormError = ({ children }: { children: React.ReactNode }) => (
  <p role="alert" className="rounded-xl bg-pn-danger-tint px-4 py-3 text-sm font-medium text-pn-danger-ink">
    {children}
  </p>
);

/** Edit the commission percent on outlet products in one platform category; empty is the default. */
export function CategoryCommissionSheet({
  categoryId,
  name,
  percent,
  fallback,
}: {
  categoryId: string;
  name: string;
  percent: number | null;
  fallback: number;
}) {
  const start = percent === null ? "" : String(percent);
  const [value, setValue] = useState(start);
  return (
    <EditSheet
      trigger={
        <Button variant="outline" className="h-11 md:h-8" aria-label={`Edit commission for ${name}`}>
          Edit
        </Button>
      }
      title={`Commission: ${name}`}
      description={`Leave it empty to use ${fallback}%. Orders already placed keep their terms.`}
      dirty={value !== start}
      disabled={value === start}
      reset={() => setValue(start)}
      label={value ? `Save ${value}%` : `Use ${fallback}%`}
      save={async () => {
        await setCategoryCommission({ categoryId, percent: value === "" ? null : Number(value) });
        return `${name}: commission saved`;
      }}
    >
      <div className="space-y-2">
        <Label htmlFor={`cat-rate-${categoryId}`}>Commission (%)</Label>
        <Input
          id={`cat-rate-${categoryId}`}
          className="h-12 text-lg font-semibold tabular-nums"
          placeholder={String(fallback)}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ""))}
        />
      </div>
    </EditSheet>
  );
}

export type WithdrawalView = {
  id: string;
  shop: string;
  /** Paise. */
  amount: number;
  status: string;
  askedOn: string;
  askedBy: string;
  approvedNote: string | null;
  payoutDetails: string;
  note: string | null;
  /** Paise: what the wallet has free. */
  available: number;
};

/**
 * One withdrawal request, start to finish in one panel: who asked, whether
 * the wallet covers it, where to send it — then approve it, record it as
 * paid, or decline it with a reason. Peace Nursery pays outside the app
 * (cash, bank transfer or UPI); recording it writes the wallet debit.
 */
export function WithdrawalSheet({ request: r }: { request: WithdrawalView }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"look" | "pay" | "decline">("look");
  const [method, setMethod] = useState<keyof typeof WITHDRAWAL_METHODS>(
    /^cash/i.test(r.payoutDetails) ? "CASH" : /^upi/i.test(r.payoutDetails) ? "UPI" : "BANK_TRANSFER"
  );
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const approved = r.status === "APPROVED";
  const short = r.available < r.amount;
  const amount = inr(r.amount);

  const run = (task: () => Promise<unknown>, done?: string) => {
    setError(null);
    startTransition(async () => {
      try {
        await task();
        if (done) {
          toast.success(done);
          setOpen(false);
        }
        router.refresh();
      } catch (e) {
        setError(errorText(e, "Could not save. Nothing was changed."));
      }
    });
  };

  return (
    <SideSheet
      open={open}
      dirty={!!(reference || note || reason)}
      busy={pending}
      onOpenChange={(next) => {
        setOpen(next);
        setStep("look");
        setError(null);
        setReference("");
        setNote("");
        setReason("");
      }}
      trigger={
        <Button className="h-11 md:h-9" aria-label={`${approved ? "Pay" : "Review"} ${amount} for ${r.shop}`}>
          {approved ? "Pay" : "Review"}
        </Button>
      }
      title={step === "pay" ? `Record ${amount} as paid` : step === "decline" ? `Decline ${amount}?` : `${amount} for ${r.shop}`}
      description={
        step === "pay"
          ? "Send the money first, then write it down here. This takes it off their wallet."
          : step === "decline"
            ? "The money stays in their wallet and they can ask again. They read your reason."
            : `${r.askedBy} asked on ${r.askedOn}`
      }
    >
        <div className="flex flex-1 flex-col gap-5">
          {step !== "decline" && (
            <>
              {approved && r.approvedNote && (
                <p className="flex gap-2.5 rounded-2xl bg-pn-success-tint p-4 text-sm text-pn-success-ink">
                  <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {r.approvedNote}
                </p>
              )}
              <section className="rounded-2xl p-4 ring-1 ring-pn-neutral-200">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold">Send it to</h3>
                    <p className="mt-1 text-base [overflow-wrap:anywhere] whitespace-pre-wrap">{r.payoutDetails}</p>
                  </div>
                  <Button
                    variant="ghost"
                    className="h-11 shrink-0 md:h-9"
                    onClick={() =>
                      navigator.clipboard.writeText(r.payoutDetails.replace(/^(UPI|Bank|Cash): /, "")).then(
                        () => toast.success("Copied"),
                        () => toast.error("Couldn't copy. Select the text instead.")
                      )
                    }
                  >
                    <Copy data-icon="inline-start" aria-hidden />
                    Copy
                  </Button>
                </div>
                {r.note && <p className="mt-3 border-t border-pn-neutral-200 pt-3 text-sm text-pn-neutral-700">“{r.note}”</p>}
              </section>
            </>
          )}

          {step === "look" && (
            <>
              <dl className="space-y-2 rounded-2xl bg-pn-sage-50 p-4 text-sm">
                <Line label="Free in their wallet" value={owes(r.available)} />
                <Line label="This request" value={`−${amount}`} />
                <Line label="Left after paying" value={owes(r.available - r.amount)} strong />
              </dl>
              {short && (
                <FormError>
                  Their wallet no longer covers this: a complaint, cash or a correction came off after they asked. Decline it and ask
                  them to request {r.available > 0 ? `up to ${inr(r.available)}` : "again later"}.
                </FormError>
              )}
              {error && <FormError>{error}</FormError>}
              <div className="mt-auto grid gap-2">
                {approved && (
                  <Button size="lg" className="h-12" disabled={pending} onClick={() => setStep("pay")}>
                    I&apos;ve sent the money
                  </Button>
                )}
                {!approved && !short && <p className="text-sm text-pn-neutral-700">Approve before you send anything. After that the shop can&apos;t cancel it.</p>}
                {!approved && !short && (
                  <Button
                    size="lg"
                    className="h-12"
                    disabled={pending}
                    aria-busy={pending}
                    onClick={() => run(() => agreeWithdrawal(r.id))}
                  >
                    <ButtonSpinner pending={pending} />
                    Approve {amount}
                  </Button>
                )}
                <Button size="lg" variant="ghost" className="h-12 text-destructive" disabled={pending} onClick={() => setStep("decline")}>
                  Decline
                </Button>
              </div>
            </>
          )}

          {step === "pay" && (
            <form
              className="flex flex-1 flex-col gap-5"
              onSubmit={(e) => {
                e.preventDefault();
                run(() => payWithdrawal({ requestId: r.id, method, reference, note }), `${amount} recorded as paid to ${r.shop}`);
              }}
            >
              <fieldset className="grid grid-cols-3 gap-2">
                <legend className="mb-2 text-sm font-semibold">How did you pay?</legend>
                {Object.entries(WITHDRAWAL_METHODS).map(([value, label]) => (
                  <Choice
                    key={value}
                    name={`method-${r.id}`}
                    checked={method === value}
                    onChange={() => setMethod(value as keyof typeof WITHDRAWAL_METHODS)}
                    label={label}
                  />
                ))}
              </fieldset>
              <div className="space-y-2">
                <Label htmlFor={`ref-${r.id}`}>{method === "CASH" ? "Who took the cash, and from whom?" : "UTR or UPI reference"}</Label>
                <Input
                  id={`ref-${r.id}`}
                  className="h-12"
                  autoComplete="off"
                  maxLength={120}
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  aria-describedby={`ref-help-${r.id}`}
                  autoFocus
                  required
                />
                <p id={`ref-help-${r.id}`} className="text-xs text-pn-neutral-650">
                  The shop sees this, so they can match it with their account.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor={`paynote-${r.id}`}>Note (optional)</Label>
                <Input id={`paynote-${r.id}`} className="h-12" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
              {error && <FormError>{error}</FormError>}
              <div className="mt-auto grid gap-2">
                <Button type="submit" size="lg" className="h-12" disabled={pending || !reference.trim()} aria-busy={pending}>
                  <ButtonSpinner pending={pending} />
                  Record {amount} as paid
                </Button>
                <Button size="lg" variant="ghost" className="h-12" disabled={pending} onClick={() => setStep("look")}>
                  Back
                </Button>
              </div>
            </form>
          )}

          {step === "decline" && (
            <form
              className="flex flex-1 flex-col gap-5"
              onSubmit={(e) => {
                e.preventDefault();
                run(() => declineWithdrawal({ requestId: r.id, reason }), `Declined. ${r.shop} was told why.`);
              }}
            >
              <div className="space-y-2">
                <Label htmlFor={`decline-${r.id}`}>What should they know?</Label>
                <Textarea id={`decline-${r.id}`} rows={4} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus required />
              </div>
              {error && <FormError>{error}</FormError>}
              <div className="mt-auto grid gap-2">
                <Button type="submit" size="lg" variant="destructive" className="h-12" disabled={pending || !reason.trim()} aria-busy={pending}>
                  <ButtonSpinner pending={pending} />
                  Decline {amount}
                </Button>
                <Button size="lg" variant="ghost" className="h-12" disabled={pending} onClick={() => setStep("look")}>
                  Back
                </Button>
              </div>
            </form>
          )}
        </div>
    </SideSheet>
  );
}
