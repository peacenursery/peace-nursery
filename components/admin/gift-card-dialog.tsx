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
  const [pending, startTransition] = useTransition();

  function submit() {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      toast.error("Enter a positive amount");
      return;
    }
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
        toast.error(errorText(e, "Could not issue that"));
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setIssued(null);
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
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="gc-amount">Amount (₹)</Label>
              <Input
                id="gc-amount"
                type="number"
                inputMode="numeric"
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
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
            <Button
              className="w-full"
              onClick={submit}
              disabled={pending}
              aria-busy={pending}
            >
              <ButtonSpinner pending={pending} />
              {pending ? "Issuing…" : "Issue"}
            </Button>
          </div>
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
  const [pending, startTransition] = useTransition();

  function toggle() {
    startTransition(async () => {
      try {
        await setGiftCardStatus(id, status === "ACTIVE" ? "DISABLED" : "ACTIVE");
        toast.success(status === "ACTIVE" ? "Card disabled" : "Card re-enabled");
        router.refresh();
      } catch (e) {
        toast.error(errorText(e, "Could not update"));
      }
    });
  }

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={toggle}
      disabled={pending}
      aria-busy={pending}
    >
      <ButtonSpinner pending={pending}>
        {status === "ACTIVE" ? (
          <Ban data-icon="inline-start" />
        ) : (
          <RotateCcw data-icon="inline-start" />
        )}
      </ButtonSpinner>
      {status === "ACTIVE" ? "Disable" : "Enable"}
    </Button>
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
