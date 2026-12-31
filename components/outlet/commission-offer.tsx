"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { proposeOutletCommission } from "@/lib/actions/outlet";
import { CommissionPreview } from "@/components/outlet/outlet-product-form";
import { errorText } from "@/lib/user-error";

/**
 * The agreed commission on an outlet product, and a box to offer another.
 * On a live product the offer waits for the catalogue team; until then the
 * agreed rate keeps applying.
 */
export function CommissionOffer({
  slug,
  productId,
  agreed,
  offered,
  pendingOffer,
  price,
}: {
  slug: string;
  productId: string;
  /** The terms in force, as text ("12% + ₹5"), or null before approval. */
  agreed: string | null;
  /** The outlet's offer on a product not yet live. */
  offered: number | null;
  /** A change request waiting on a live product. */
  pendingOffer: number | null;
  /** First size's price, for the preview. */
  price: number;
}) {
  const [value, setValue] = useState(String(pendingOffer ?? offered ?? ""));
  const [pending, start] = useTransition();
  const router = useRouter();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      try {
        await proposeOutletCommission(slug, productId, Number(value));
        toast.success(agreed ? "Offer sent. The current rate applies until it's approved." : "Offer updated");
        router.refresh();
      } catch (error) {
        toast.error(errorText(error, "Could not send the offer"));
      }
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4 p-5">
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Agreed commission</dt>
          <dd className="text-base font-medium">{agreed ?? "Not agreed yet"}</dd>
        </div>
        {(pendingOffer ?? offered) != null && (
          <div>
            <dt className="text-muted-foreground">{agreed ? "Your new offer, in review" : "Your offer, in review"}</dt>
            <dd className="text-base font-medium">{pendingOffer ?? offered}%</dd>
          </div>
        )}
      </dl>
      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-2">
          <Label htmlFor="commission-offer">{agreed ? "Offer a different rate (%)" : "Change your offer (%)"}</Label>
          <Input
            id="commission-offer"
            className="w-32"
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ""))}
            required
          />
        </div>
        <Button type="submit" variant="outline" disabled={pending || !value} aria-busy={pending}>
          <ButtonSpinner pending={pending} />
          {agreed ? "Send offer for review" : "Update offer"}
        </Button>
        <CommissionPreview percent={value ? Number(value) : NaN} price={price} />
      </div>
    </form>
  );
}
