"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { EditSheet } from "@/components/shared/edit-sheet";
import { proposeOutletCommission } from "@/lib/actions/outlet";
import { CommissionPreview } from "@/components/outlet/outlet-product-form";

/**
 * The agreed commission on an outlet product, and a panel to offer another.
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
  const start = String(pendingOffer ?? offered ?? "");
  const [value, setValue] = useState(start);
  return (
    <div className="space-y-4 px-5 pb-5">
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
      <EditSheet
        trigger={
          <Button variant="outline" className="h-11 md:h-9">
            <Pencil data-icon="inline-start" aria-hidden />
            {agreed ? "Offer a different rate" : "Change your offer"}
          </Button>
        }
        title={agreed ? "Offer a different rate" : "Change your offer"}
        description={agreed ? `You keep selling at ${agreed} until the catalogue team approves this.` : "The catalogue team agrees it when they review the product."}
        dirty={value !== start}
        disabled={!value || value === start}
        reset={() => setValue(start)}
        label={value ? `Offer ${value}%` : "Enter a rate"}
        save={async () => {
          await proposeOutletCommission(slug, productId, Number(value));
          return agreed ? "Offer sent. The current rate applies until it's approved." : "Offer updated";
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="commission-offer">Commission (%)</Label>
          <Input
            id="commission-offer"
            className="h-12 text-lg font-semibold tabular-nums"
            inputMode="decimal"
            autoComplete="off"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ""))}
            required
          />
        </div>
        <CommissionPreview percent={value ? Number(value) : NaN} price={price} />
      </EditSheet>
    </div>
  );
}
