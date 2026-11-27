"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { setProductCharges, setProductCommission } from "@/lib/actions/products";
import { Switch } from "@/components/ui/switch";
import { GATEWAY_FEE_RATE, GST_ON_COMMISSION_RATE, TCS_RATE } from "@/lib/constants";
import { draftOf, termsOf, type CommissionDraft, type ProductCharges } from "@/lib/commission";


const FIELDS: Array<{ key: keyof CommissionDraft; label: string; hint: string }> = [
  { key: "percent", label: "Percent", hint: "%" },
  { key: "flat", label: "Plus flat", hint: "₹ per unit" },
  { key: "min", label: "At least", hint: "₹ per unit" },
  { key: "max", label: "At most", hint: "₹ per unit" },
];

/** Four small inputs: percent, flat ₹, min ₹, max ₹ (all per unit). */
export function CommissionFields({
  value,
  onChange,
  idPrefix,
}: {
  value: CommissionDraft;
  onChange: (next: CommissionDraft) => void;
  idPrefix: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {FIELDS.map((f) => (
        <div key={f.key} className="space-y-1">
          <Label htmlFor={`${idPrefix}-${f.key}`} className="text-xs">
            {f.label} <span className="font-normal text-muted-foreground">({f.hint})</span>
          </Label>
          <Input
            id={`${idPrefix}-${f.key}`}
            inputMode="decimal"
            value={value[f.key]}
            onChange={(e) => onChange({ ...value, [f.key]: e.target.value.replace(/[^\d.]/g, "") })}
          />
        </div>
      ))}
    </div>
  );
}

/**
 * The admin's commission panel on a product page. A platform product with no
 * terms stays on supply price for partners; setting terms moves it to commission.
 */
export function ProductCommissionForm({
  productId,
  kind,
  initial,
}: {
  productId: string;
  kind: string;
  initial: CommissionDraft;
}) {
  const [draft, setDraft] = useState(initial);
  const [pending, start] = useTransition();
  const router = useRouter();

  function save(clear = false) {
    start(async () => {
      try {
        await setProductCommission(productId, clear ? null : termsOf(draft));
        if (clear) setDraft(draftOf(null));
        toast.success(clear ? "Back on supply price for partners" : "Commission saved. New orders use it.");
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not save the commission");
      }
    });
  }

  return (
    <div className="space-y-4 p-5">
      <p className="text-sm text-muted-foreground">
        {kind === "PLATFORM"
          ? "Leave empty to pay partner nurseries their supply price for this product. With a commission, they keep the sale and Peace Nursery takes this cut."
          : "What Peace Nursery keeps when the outlet sells this. Orders already placed keep the terms they were placed under."}
      </p>
      <CommissionFields value={draft} onChange={setDraft} idPrefix={`commission-${productId}`} />
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => save()} disabled={pending || draft.percent === ""} aria-busy={pending}>
          <ButtonSpinner pending={pending} />
          Save commission
        </Button>
        {kind === "PLATFORM" && initial.percent !== "" && (
          <Button variant="outline" onClick={() => save(true)} disabled={pending}>
            Use supply price instead
          </Button>
        )}
      </div>
    </div>
  );
}

const CHARGES: Array<{ key: keyof ProductCharges; label: string; hint: string }> = [
  { key: "gst", label: "GST on commission", hint: `${GST_ON_COMMISSION_RATE * 100}% of the commission, charged to the partner` },
  { key: "tcs", label: "TCS", hint: `${TCS_RATE * 100}% of the sale, collected for the government. Off for GST-exempt goods such as live plants.` },
  { key: "gateway", label: "Gateway fee", hint: `${GATEWAY_FEE_RATE * 100}% of what the customer paid online. Never on cash orders.` },
];

/**
 * The admin's switches for what a partner pays on top of the commission when
 * it sells this product. Each saves on its own; orders already placed keep
 * the switches they were placed under.
 */
export function ProductChargesForm({ productId, initial }: { productId: string; initial: ProductCharges }) {
  const [charges, setCharges] = useState(initial);
  const [pending, start] = useTransition();
  const router = useRouter();

  function flip(key: keyof ProductCharges, on: boolean) {
    const next = { ...charges, [key]: on };
    setCharges(next);
    start(async () => {
      try {
        await setProductCharges(productId, next);
        toast.success(`${CHARGES.find((c) => c.key === key)!.label} ${on ? "charged" : "not charged"} on new orders`);
        router.refresh();
      } catch (error) {
        setCharges(charges);
        toast.error(error instanceof Error ? error.message : "Could not save");
      }
    });
  }

  return (
    <ul className="divide-y">
      {CHARGES.map((c) => (
        <li key={c.key} className="flex items-center justify-between gap-4 px-5 py-3.5">
          <label htmlFor={`charge-${productId}-${c.key}`} className="min-w-0 cursor-pointer">
            <span className="block text-sm font-medium">{c.label}</span>
            <span className="block text-[0.8125rem] text-pn-neutral-650">{c.hint}</span>
          </label>
          <Switch
            id={`charge-${productId}-${c.key}`}
            checked={charges[c.key]}
            disabled={pending}
            onCheckedChange={(on) => flip(c.key, on)}
            aria-label={c.label}
          />
        </li>
      ))}
    </ul>
  );
}
