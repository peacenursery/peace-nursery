"use client";

import { useCloseDialog } from "@/components/shared/action-dialog";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, TicketPercent, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { ButtonSpinner } from "@/components/ui/loaders";
import { ChoiceGroup } from "@/components/customer/choice-group";
import type { SimpleCouponInput } from "@/lib/coupon-rule";
import { errorText } from "@/lib/user-error";

const num = (s: string) => (s.trim() === "" ? null : Number(s));
const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/**
 * A new discount code: shops for their own products, admins for the whole
 * store. `create` is the server action that saves it; an admin's comes back
 * with `live: false` when the discount is big enough to need a second admin.
 */
export type CouponFormValues = {
  code: string;
  type: "PERCENT" | "FLAT";
  value: number;
  minOrder: number | null;
  maxDiscount: number | null;
  usageLimit: number | null;
  perUserLimit: number | null;
  endAt: Date | null;
};

const str = (n: number | null | undefined) => (n == null ? "" : String(n));
const isoDay = (d: Date | null) =>
  d ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d) : "";

export function NewCouponForm({
  create,
  note,
  spendLabel = "Minimum spend (₹)",
  canShowInCart,
  initial,
  limited,
  pendingMessage = "A discount this big needs a second admin to approve it: open it under Pricing rules.",
  onDone,
}: {
  create: (input: SimpleCouponInput) => Promise<unknown>;
  note: string;
  spendLabel?: string;
  /** Offer "list it in the cart" (Peace Nursery's coupons only). */
  canShowInCart?: boolean;
  /** Editing an existing coupon: its values, and the code can't change. */
  initial?: CouponFormValues;
  /** Already used: only the limits and the end date can change. */
  limited?: boolean;
  /** Said when the save comes back `live: false`. */
  pendingMessage?: string;
  onDone?: () => void;
}) {
  const editing = !!initial;
  const [code, setCode] = useState(initial?.code ?? "");
  const [type, setType] = useState<"PERCENT" | "FLAT">(initial?.type ?? "PERCENT");
  const [value, setValue] = useState(str(initial?.value));
  const [minOrder, setMinOrder] = useState(str(initial?.minOrder));
  const [maxDiscount, setMaxDiscount] = useState(str(initial?.maxDiscount));
  const [usageLimit, setUsageLimit] = useState(str(initial?.usageLimit));
  const [perUser, setPerUser] = useState(initial ? str(initial.perUserLimit) : "1");
  const [endDate, setEndDate] = useState(isoDay(initial?.endAt ?? null));
  const [showInCart, setShowInCart] = useState(true);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const close = useCloseDialog();

  function reset() {
    setCode("");
    setValue("");
    setMinOrder("");
    setMaxDiscount("");
    setUsageLimit("");
    setPerUser("1");
    setEndDate("");
  }

  // The coupon in one sentence, as a shopper would hear it.
  const v = Number(value) || 0;
  const summary = v
    ? [
        type === "PERCENT" ? `${v}% off` : `${inr(v)} off`,
        type === "PERCENT" && num(maxDiscount) ? `up to ${inr(Number(maxDiscount))}` : null,
        num(minOrder) ? `on ${inr(Number(minOrder))} or more` : null,
        `${num(perUser) ?? "any number of"} use${num(perUser) === 1 ? "" : "s"} per customer`,
        num(usageLimit) ? `first ${num(usageLimit)} uses only` : null,
        endDate ? `until ${new Date(endDate).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : null,
      ]
        .filter(Boolean)
        .join(", ")
    : null;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          try {
            const result = await create({
              code,
              type,
              value: Number(value),
              minOrder: num(minOrder),
              maxDiscount: type === "PERCENT" ? num(maxDiscount) : null,
              usageLimit: num(usageLimit),
              perUserLimit: num(perUser),
              // End of that day in India.
              endAt: endDate ? new Date(`${endDate}T23:59:59+05:30`).toISOString() : null,
              ...(canShowInCart ? { showInCart } : {}),
            });
            if (result && typeof result === "object" && "live" in result && !result.live) {
              toast.info(`${code.toUpperCase()} is saved. ${pendingMessage}`);
            } else {
              toast.success(editing ? `${code.toUpperCase()} updated` : `Coupon ${code.toUpperCase()} is live`);
            }
            if (!editing) reset();
            onDone?.();
            close?.();
            router.refresh();
          } catch (error) {
            toast.error(errorText(error, "Could not create the coupon"));
          }
        });
      }}
    >
      {/* On its own line: its 44px pills next to 32px inputs threw the row's labels out of line. */}
      {limited && (
        <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
          Customers have used this code, so only its limits and end date can change. For a different discount, make a new code.
        </p>
      )}
      <fieldset disabled={limited} className="contents">
      <ChoiceGroup
        label="Discount"
        value={type}
        onChange={(v) => setType(v as "PERCENT" | "FLAT")}
        options={[
          { value: "PERCENT", label: "% off" },
          { value: "FLAT", label: "₹ off" },
        ]}
      />
      {/* Some labels wrap at four columns: line the fields up, not the labels. */}
      <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="pn-coupon-code">Code</Label>
          <Input
            id="pn-coupon-code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))}
            placeholder="DIWALI10"
            maxLength={20}
            readOnly={editing}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pn-coupon-value">{type === "PERCENT" ? "Percent off" : "Rupees off"}</Label>
          <Input id="pn-coupon-value" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} required />
        </div>
        {type === "PERCENT" && (
          <div className="space-y-1.5">
            <Label htmlFor="pn-coupon-max">Most it takes off (₹, optional)</Label>
            <Input id="pn-coupon-max" inputMode="decimal" value={maxDiscount} onChange={(e) => setMaxDiscount(e.target.value)} />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="pn-coupon-min">{spendLabel}</Label>
          <Input id="pn-coupon-min" inputMode="decimal" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} placeholder="None" />
        </div>
      </div>
      </fieldset>
      <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="pn-coupon-limit">Total uses (optional)</Label>
          <Input id="pn-coupon-limit" inputMode="numeric" value={usageLimit} onChange={(e) => setUsageLimit(e.target.value)} placeholder="No limit" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pn-coupon-per-user">Uses per customer</Label>
          <Input id="pn-coupon-per-user" inputMode="numeric" value={perUser} onChange={(e) => setPerUser(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pn-coupon-end">Ends on (optional)</Label>
          <Input id="pn-coupon-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
      </div>
      {canShowInCart && (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={showInCart} onCheckedChange={(c) => setShowInCart(c === true)} />
          Show it in the cart, so shoppers can tap to apply it
          <span className="text-muted-foreground">(untick for a secret code you hand out)</span>
        </label>
      )}

      {/* How it reads to a shopper. */}
      <div className="flex items-center gap-2 rounded-lg border border-dashed border-pn-green-700 bg-pn-sage-100 px-3 py-2 text-sm">
        <TicketPercent className="size-4 shrink-0 text-pn-green-700" aria-hidden />
        <span className="font-mono font-semibold">{code || "CODE"}</span>
        <span className="text-muted-foreground">· {summary ?? "fill in the discount to see it here"}</span>
      </div>
      <p className="text-xs text-muted-foreground">{note}</p>
      <Button type="submit" className="h-11 md:h-8" disabled={pending || !code || !Number(value)} aria-busy={pending}>
        <ButtonSpinner pending={pending} />
        {editing ? "Save changes" : "Create coupon"}
      </Button>
    </form>
  );
}

/** Pause a coupon or switch it back on; `toggle` is the bound server action. */
export function CouponStatusButton({ toggle, active }: { toggle: () => Promise<unknown>; active: boolean }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" className="h-11 md:h-8">
          {active ? "Pause" : "Switch on"}
        </Button>
      }
      title={active ? "Pause this coupon?" : "Switch this coupon on?"}
      confirm={active ? "Pause coupon" : "Switch it on"}
      onConfirm={async () => {
        await toggle();
        toast.success(active ? "Coupon paused" : "Coupon switched back on");
        router.refresh();
      }}
    >
      {active
        ? "Customers can't use the code until you switch it back on. Orders already placed keep their discount."
        : "Customers can use the code straight away."}
    </ConfirmDialog>
  );
}

/** Edit a coupon in a dialog; `save` is the bound update action. */
export function EditCouponDialog({
  save,
  initial,
  limited,
  note,
  spendLabel,
}: {
  save: (input: SimpleCouponInput) => Promise<unknown>;
  initial: CouponFormValues;
  limited: boolean;
  note: string;
  spendLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" className="h-11 md:h-8" />}>
        <Pencil data-icon="inline-start" />
        Edit
      </DialogTrigger>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Edit {initial.code}</DialogTitle>
        </DialogHeader>
        <NewCouponForm
          create={save}
          initial={initial}
          limited={limited}
          note={note}
          spendLabel={spendLabel}
          pendingMessage="A discount this big waits for Peace Nursery to approve it. We'll tell you when it's live."
          onDone={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

/** Delete an unused coupon, or retire a used one (its sales stay on record). */
export function DeleteCouponButton({ remove, used }: { remove: () => Promise<unknown>; used: boolean }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" className="h-11 text-destructive md:h-8">
          <Trash2 data-icon="inline-start" />
          {used ? "Retire" : "Delete"}
        </Button>
      }
      title={used ? "Retire this coupon?" : "Delete this coupon?"}
      confirm={used ? "Retire coupon" : "Delete coupon"}
      destructive
      onConfirm={async () => {
        await remove();
        toast.success(used ? "Coupon retired" : "Coupon deleted");
        router.refresh();
      }}
    >
      {used ? "It stops working straight away. Its past sales stay on record." : "Nobody has used it, so nothing else changes. This can't be undone."}
    </ConfirmDialog>
  );
}
