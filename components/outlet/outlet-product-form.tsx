"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Panel } from "@/components/admin/page-header";
import { ImageUploadField } from "@/components/outlet/image-upload-field";
import { ProductPreview } from "@/components/admin/product-preview";
import {
  createOutletCategory,
  createOutletProduct,
  updateOutletProduct,
} from "@/lib/actions/outlet";
import { errorText } from "@/lib/user-error";

type Option = { id: string; name: string };
type Content = {
  name: string;
  shortDescription: string;
  description: string;
  careGuide: string;
  platformCategoryId: string;
  outletCategoryId: string | null;
  deliveryRestriction: "NONE" | "LOCAL_ONLY";
  images: string[];
};
type NewVariant = { name: string; price: string; comparePrice: string; stock: string };

const NO_STORE_CATEGORY = "__none__";

/**
 * Create or edit an outlet's own product. On create it also takes the sizes,
 * prices and opening stock. Edits to a live product are sent for review
 * rather than applied (updateOutletProduct says so in its result).
 */
export function OutletProductForm({
  slug,
  productId,
  initial,
  platformCategories,
  storeCategories,
  outletName,
  prices = [],
  defaultCommission = 12,
}: {
  slug: string;
  productId?: string;
  initial?: Content;
  platformCategories: Option[];
  storeCategories: Option[];
  /** For the preview card's "Sold by". */
  outletName: string;
  /** An existing product's prices, for the preview (new ones come from the form). */
  prices?: { price: number; comparePrice: number | null }[];
  /** Prefilled offer: the shop category's usual rate. */
  defaultCommission?: number;
}) {
  const [content, setContent] = useState<Content>(
    initial ?? {
      name: "",
      shortDescription: "",
      description: "",
      careGuide: "",
      platformCategoryId: "",
      outletCategoryId: null,
      deliveryRestriction: "NONE",
      images: [],
    }
  );
  const [variants, setVariants] = useState<NewVariant[]>([
    { name: "", price: "", comparePrice: "", stock: "" },
  ]);
  const [commission, setCommission] = useState(String(defaultCommission));
  const [categories, setCategories] = useState(storeCategories);
  const [newCategory, setNewCategory] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const set = <K extends keyof Content>(key: K, value: Content[K]) =>
    setContent((c) => ({ ...c, [key]: value }));

  function addCategory() {
    if (!newCategory.trim()) return;
    startTransition(async () => {
      try {
        const { id } = await createOutletCategory(slug, newCategory.trim());
        setCategories((c) => [...c, { id, name: newCategory.trim() }]);
        set("outletCategoryId", id);
        setNewCategory("");
      } catch (error) {
        toast.error(errorText(error, "Could not add the category"));
      }
    });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!content.platformCategoryId) {
      toast.error("Choose a shop category");
      return;
    }
    startTransition(async () => {
      try {
        if (productId) {
          await updateOutletProduct(slug, productId, content);
          toast.success("Sent to the catalogue team for review");
          router.refresh();
        } else {
          const { id } = await createOutletProduct(slug, {
            ...content,
            variants: variants.map((v) => ({
              name: v.name,
              price: Number(v.price),
              comparePrice: v.comparePrice ? Number(v.comparePrice) : null,
              stock: Number(v.stock || 0),
            })),
            commissionPercent: Number(commission),
          });
          toast.success("Sent to the catalogue team — it goes live once they approve it");
          router.push(`/outlet/${slug}/products/${id}`);
        }
      } catch (error) {
        toast.error(errorText(error, "Could not save the product"));
      }
    });
  }

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]">
    <form onSubmit={submit} className="space-y-6">
      <Panel title="Details" bodyClassName="space-y-4 p-5">
        <div className="space-y-2">
          <Label htmlFor="op-name">Name</Label>
          <Input id="op-name" value={content.name} onChange={(e) => set("name", e.target.value)} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="op-short">One-line description</Label>
          <Input
            id="op-short"
            value={content.shortDescription}
            onChange={(e) => set("shortDescription", e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="op-desc">Description</Label>
          <Textarea
            id="op-desc"
            rows={4}
            value={content.description}
            onChange={(e) => set("description", e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="op-care">Care guide</Label>
          <Textarea
            id="op-care"
            rows={3}
            value={content.careGuide}
            onChange={(e) => set("careGuide", e.target.value)}
          />
        </div>
        <ImageUploadField value={content.images} onChange={(urls) => set("images", urls)} />
      </Panel>

      <Panel title="Where it shows" bodyClassName="grid gap-4 p-5 md:grid-cols-3">
        <div className="space-y-2">
          <Label id="op-platform-cat">Shop category</Label>
          <Select
            items={Object.fromEntries(platformCategories.map((c) => [c.id, c.name]))}
            value={content.platformCategoryId || null}
            onValueChange={(v) => v && set("platformCategoryId", v)}
          >
            <SelectTrigger aria-labelledby="op-platform-cat" className="w-full">
              <SelectValue placeholder="Where shoppers find it" />
            </SelectTrigger>
            <SelectContent>
              {platformCategories.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label id="op-store-cat">Your store category</Label>
          <Select
            items={{
              [NO_STORE_CATEGORY]: "None",
              ...Object.fromEntries(categories.map((c) => [c.id, c.name])),
            }}
            value={content.outletCategoryId ?? NO_STORE_CATEGORY}
            onValueChange={(v) => set("outletCategoryId", !v || v === NO_STORE_CATEGORY ? null : v)}
          >
            <SelectTrigger aria-labelledby="op-store-cat" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_STORE_CATEGORY}>None</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex gap-2">
            <Input
              aria-label="New store category"
              placeholder="New category"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
            />
            <Button type="button" variant="outline" className="h-11 md:h-8" onClick={addCategory} disabled={pending}>
              Add
            </Button>
          </div>
        </div>
        <div className="space-y-2">
          <Label id="op-delivery">Delivery</Label>
          <Select
            items={{ NONE: "Any delivery", LOCAL_ONLY: "Local delivery only" }}
            value={content.deliveryRestriction}
            onValueChange={(v) => v && set("deliveryRestriction", v as Content["deliveryRestriction"])}
          >
            <SelectTrigger aria-labelledby="op-delivery" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="NONE">Any delivery</SelectItem>
              <SelectItem value="LOCAL_ONLY">Local delivery only</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Panel>

      {!productId && (
        <Panel title="Sizes, prices and stock" bodyClassName="space-y-3 p-5">
          {/* Column names on a desk; phones keep the placeholders. */}
          <div
            aria-hidden
            className="hidden gap-2 text-xs font-medium text-muted-foreground sm:grid sm:grid-cols-[2fr_1fr_1fr_1fr_auto]"
          >
            <span>Size</span>
            <span>Price (₹)</span>
            <span>MRP (₹)</span>
            <span>In stock</span>
            <span className="w-11 md:w-8" />
          </div>
          {variants.map((v, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
              <Input
                aria-label={`Size ${i + 1} name`}
                placeholder="e.g. Medium (6 inch)"
                className="col-span-2 sm:col-span-1"
                value={v.name}
                onChange={(e) => setVariants((all) => all.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                required
              />
              <Input
                aria-label={`Size ${i + 1} price`}
                placeholder="Price ₹"
                inputMode="decimal"
                value={v.price}
                onChange={(e) => setVariants((all) => all.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))}
                required
              />
              <Input
                aria-label={`Size ${i + 1} MRP`}
                placeholder="MRP ₹ (optional)"
                inputMode="decimal"
                value={v.comparePrice}
                onChange={(e) =>
                  setVariants((all) => all.map((x, j) => (j === i ? { ...x, comparePrice: e.target.value } : x)))
                }
              />
              <Input
                aria-label={`Size ${i + 1} stock`}
                placeholder="Stock"
                inputMode="numeric"
                value={v.stock}
                onChange={(e) =>
                  setVariants((all) => all.map((x, j) => (j === i ? { ...x, stock: e.target.value.replace(/\D/g, "") } : x)))
                }
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 md:size-8"
                aria-label={`Remove size ${i + 1}`}
                disabled={variants.length === 1}
                onClick={() => setVariants((all) => all.filter((_, j) => j !== i))}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            className="h-11 md:h-8"
            onClick={() => setVariants((all) => [...all, { name: "", price: "", comparePrice: "", stock: "" }])}
          >
            <Plus data-icon="inline-start" />
            Add a size
          </Button>
        </Panel>
      )}

      {!productId && (
        <Panel title="Commission you offer" bodyClassName="space-y-3 p-5">
          <p className="text-sm text-muted-foreground">
            What Peace Nursery keeps from each sale of this product. The catalogue team agrees it or suggests another
            rate when they review the product; it goes live only once you both agree.
          </p>
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-2">
              <Label htmlFor="op-commission">Commission (%)</Label>
              <Input
                id="op-commission"
                className="w-32"
                inputMode="decimal"
                value={commission}
                onChange={(e) => setCommission(e.target.value.replace(/[^\d.]/g, ""))}
                required
              />
            </div>
            <CommissionPreview percent={Number(commission)} price={Number(variants[0]?.price) || 0} />
          </div>
        </Panel>
      )}

      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        <ButtonSpinner pending={pending} />
        {pending ? "Saving…" : productId ? "Send changes for review" : "Send for review"}
      </Button>
    </form>

    {/* Follows the form as it's filled in. */}
    <aside className="xl:sticky xl:top-20">
      <ProductPreview
        name={content.name}
        slug={content.name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}
        shortDescription={content.shortDescription}
        sellerName={outletName}
        prices={productId ? prices : variants.map((x) => ({ price: Number(x.price), comparePrice: x.comparePrice ? Number(x.comparePrice) : null }))}
        images={content.images}
      />
    </aside>
    </div>
  );
}

/** "On ₹500 you keep ₹440": the first size's price at the offered rate. */
export function CommissionPreview({ percent, price }: { percent: number; price: number }) {
  if (!price || !Number.isFinite(percent)) return null;
  const cut = Math.round(price * percent) / 100;
  const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  return (
    <p className="pb-2 text-sm">
      On {inr(price)} Peace Nursery keeps <strong>{inr(cut)}</strong> and you keep <strong>{inr(price - cut)}</strong>
      <span className="block text-xs text-muted-foreground">Before GST on the commission, TCS and TDS.</span>
    </p>
  );
}
