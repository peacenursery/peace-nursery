"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useCloseDialog } from "@/components/shared/action-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ImageUploadField } from "@/components/outlet/image-upload-field";
import { saveListing } from "@/lib/actions/outlet";
import { errorText } from "@/lib/user-error";

/** `shopPrice`: what it sells for in shops unless this one sets its own; null when it isn't sold in shops. */
type Choice = { id: string; label: string; band: string | null; shopPrice: number | null };

/**
 * List a platform product, or change a listing's terms. The supply price is
 * what the outlet is paid per unit; the customer price stays the
 * platform's. Height and photos are for the catalogue team's size check —
 * customers always see the platform's own photos.
 */
export function ListingForm({
  slug,
  choices,
  initial,
}: {
  slug: string;
  /** Catalogue variants to choose from; a single fixed one when editing. */
  choices: Choice[];
  initial?: { variantId: string; supplyPrice: number; shopPrice: number | null; actualHeightCm: number | null; photos: string[]; available: number };
}) {
  const [variantId, setVariantId] = useState(initial?.variantId ?? "");
  const [supplyPrice, setSupplyPrice] = useState(initial ? String(initial.supplyPrice) : "");
  const [shopPrice, setShopPrice] = useState(initial?.shopPrice?.toString() ?? "");
  const [height, setHeight] = useState(initial?.actualHeightCm?.toString() ?? "");
  const [photos, setPhotos] = useState<string[]>(initial?.photos ?? []);
  const [available, setAvailable] = useState(initial ? String(initial.available) : "0");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const close = useCloseDialog();
  const chosen = choices.find((c) => c.id === variantId);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!variantId) {
      toast.error("Choose a product");
      return;
    }
    startTransition(async () => {
      try {
        const { listingStatus } = await saveListing(slug, {
          variantId,
          supplyPrice: Number(supplyPrice),
          shopPrice: shopPrice ? Number(shopPrice) : null,
          actualHeightCm: height ? Number(height) : null,
          photos,
          available: Number(available || 0),
        });
        toast.success(
          listingStatus === "PENDING" ? "Sent to the catalogue team for review" : "Listing saved"
        );
        close?.();
        if (!initial) {
          setVariantId("");
          setSupplyPrice("");
          setShopPrice("");
          setHeight("");
          setPhotos([]);
          setAvailable("0");
        }
        router.refresh();
      } catch (error) {
        toast.error(errorText(error, "Could not save the listing"));
      }
    });
  }

  const idPrefix = `listing-${initial?.variantId ?? "new"}`;

  return (
    <form onSubmit={submit} className="space-y-4">
      {!initial && (
        <div className="space-y-2">
          <Label id={`${idPrefix}-variant`}>Product from the Peace Nursery catalogue</Label>
          <Select
            items={Object.fromEntries(choices.map((c) => [c.id, c.label]))}
            value={variantId || null}
            onValueChange={(v) => setVariantId(v ?? "")}
          >
            <SelectTrigger aria-required="true" aria-labelledby={`${idPrefix}-variant`} className="w-full">
              <SelectValue placeholder="Choose what you'll stock" />
            </SelectTrigger>
            <SelectContent>
              {choices.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {chosen?.band && (
        <p className="text-sm text-muted-foreground">
          Size band for this variant: {chosen.band}. Your plant has to fall
          inside it, measured from the soil to the tallest point.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-supply`}>You&apos;re paid per unit (₹)</Label>
          <Input
            id={`${idPrefix}-supply`}
            inputMode="decimal"
            value={supplyPrice}
            onChange={(e) => setSupplyPrice(e.target.value)}
            required
          />
        </div>
        {chosen?.shopPrice != null && (
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-shop`}>Price in your shop (₹)</Label>
            <Input
              id={`${idPrefix}-shop`}
              inputMode="decimal"
              value={shopPrice}
              onChange={(e) => setShopPrice(e.target.value.replace(/[^\d.]/g, ""))}
              placeholder={`${chosen.shopPrice}, the usual price`}
              aria-describedby={`${idPrefix}-shop-hint`}
            />
            <p id={`${idPrefix}-shop-hint`} className="text-xs text-pn-neutral-650">
              What people pay when they scan its QR here. Leave it empty for ₹{chosen.shopPrice.toLocaleString("en-IN")}.
            </p>
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-height`}>Actual height (cm)</Label>
          <Input
            id={`${idPrefix}-height`}
            inputMode="numeric"
            value={height}
            onChange={(e) => setHeight(e.target.value.replace(/\D/g, ""))}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-stock`}>On the shelf</Label>
          <Input
            id={`${idPrefix}-stock`}
            inputMode="numeric"
            value={available}
            onChange={(e) => setAvailable(e.target.value.replace(/\D/g, ""))}
          />
        </div>
      </div>
      <ImageUploadField value={photos} onChange={setPhotos} max={4} label="Photos of your plant (for review only)" />
      <Button type="submit" className="h-11 md:h-8" disabled={pending} aria-busy={pending}>
        <ButtonSpinner pending={pending} />
        {pending ? "Saving…" : initial ? "Save listing" : "List it"}
      </Button>
    </form>
  );
}
