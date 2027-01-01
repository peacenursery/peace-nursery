"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Ban, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { issueGiftCard, setGiftCardStatus } from "@/lib/actions/gift-cards";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { errorText } from "@/lib/user-error";

/**
 * Issuing a gift card creates real liability, so the dialog shows the code
 * once it exists and says plainly that it will not be shown again in full
 * anywhere the recipient can reach.
 */
export function IssueGiftCardDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("500");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [issued, setIssued] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const value = Number(amount);
  const valid = Number.isFinite(value) && value > 0;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        const card = await issueGiftCard({
          amount: value,
          issuedToEmail: email || undefined,
          note: note || undefined,
        });
        setIssued(card.code);
        toast.success("Gift card issued");
        router.refresh();
      } catch (e) {
        setError(errorText(e, "Couldn't issue the card. Nothing was created."));
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setOpen(next);
        if (!next) {
          setIssued(null);
          setAmount("500");
          setError(null);
          setEmail("");
          setNote("");
        }
      }}
    >
      <DialogTrigger
        render={
          <Button size="sm">
            <Plus data-icon="inline-start" />
            Issue gift card
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Issue a gift card</DialogTitle>
        </DialogHeader>

        {/* The card as the recipient would picture it: amount and code. */}
        <GiftCardFace amount={Number(amount) || 0} code={issued} />

        {issued ? (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Send this to the recipient. It is spendable by anyone who has it,
              so treat it like cash.
            </p>
            <Button className="w-full" onClick={() => setOpen(false)}>
              Done
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="gc-amount">Amount (₹)</Label>
              <Input
                id="gc-amount"
                inputMode="decimal"
                autoComplete="off"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="gc-email">Issued to (optional)</Label>
              <Input
                id="gc-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="recipient@example.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="gc-note">Note (internal, optional)</Label>
              <Input
                id="gc-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Diwali hamper, replacement for PN1234…"
              />
            </div>
            {error && (
              <p role="alert" className="text-sm font-medium text-destructive">
                {error}
              </p>
            )}
            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={pending || !valid}
              aria-busy={pending}
            >
              <ButtonSpinner pending={pending} />
              {pending ? "Issuing…" : valid ? `Issue ₹${value.toLocaleString("en-IN")} gift card` : "Enter an amount"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function GiftCardRowActions({
  id,
  status,
}: {
  id: string;
  status: string;
}) {
  const router = useRouter();
  const active = status === "ACTIVE";
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" className="h-11 md:h-8">
          {active ? <Ban data-icon="inline-start" /> : <RotateCcw data-icon="inline-start" />}
          {active ? "Disable" : "Enable"}
        </Button>
      }
      title={active ? "Disable this gift card?" : "Enable this gift card?"}
      confirm={active ? "Disable card" : "Enable card"}
      destructive={active}
      onConfirm={async () => {
        await setGiftCardStatus(id, active ? "DISABLED" : "ACTIVE");
        toast.success(active ? "Card disabled" : "Card enabled");
        router.refresh();
      }}
    >
      {active
        ? "Nobody can pay with it until you enable it again. Its balance stays."
        : "Anyone with the code can spend its balance again."}
    </ConfirmDialog>
  );
}

/** A gift card, drawn: the brand, the amount, and the code once issued. */
function GiftCardFace({ amount, code }: { amount: number; code: string | null }) {
  return (
    <div className="pn-band-pine relative aspect-[1.6] overflow-hidden rounded-xl p-5 shadow-pn-md">
      <div className="relative flex h-full flex-col justify-between">
        <p className="text-sm font-medium tracking-wide opacity-80">Peace Nursery · Gift card</p>
        <p className="text-4xl font-semibold tabular-nums">₹{amount.toLocaleString("en-IN")}</p>
        <div>
          <p className="text-xs opacity-70">Code</p>
          <p className="font-mono text-lg font-semibold tracking-widest">{code ?? "XXXX-XXXX-XXXX"}</p>
        </div>
      </div>
    </div>
  );
}
