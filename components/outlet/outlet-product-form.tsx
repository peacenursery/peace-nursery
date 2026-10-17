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
import { ImageUploadField } from "@/components/outlet/image-upload-field";
import {
  createOutletCategory,
  createOutletProduct,
  updateOutletProduct,
} from "@/lib/actions/outlet";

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
}: {
  slug: string;
  productId?: string;
  initial?: Content;
  platformCategories: Option[];
  storeCategories: Option[];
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
    { name: "", price: "", comparePrice: "", stock: "0" },
  ]);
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
        toast.error(error instanceof Error ? error.message : "Could not add the category");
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
          });
          toast.success("Sent to the catalogue team — it goes live once they approve it");
          router.push(`/outlet/${slug}/products/${id}`);
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not save the product");
      }
    });
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <section className="pn-card space-y-4 p-5">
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
      </section>

      <section className="pn-card grid gap-4 p-5 md:grid-cols-3">
        <div className="space-y-2">
          <Label id="op-platform-cat">Shop category</Label>
          <Select
            items={Object.fromEntries(platformCategories.map((c) => [c.id, c.name]))}
            value={content.platformCategoryId || null}
            onValueChange={(v) => v && set("platformCategoryId", v)}
          >
            <SelectTrigger aria-labelledby="op-platform-cat">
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
            <SelectTrigger aria-labelledby="op-store-cat">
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
            <Button type="button" variant="outline" onClick={addCategory} disabled={pending}>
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
            <SelectTrigger aria-labelledby="op-delivery">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="NONE">Any delivery</SelectItem>
              <SelectItem value="LOCAL_ONLY">Local delivery only</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </section>

      {!productId && (
        <section className="pn-card space-y-3 p-5">
          <p className="font-medium">Sizes, prices and stock</p>
          {variants.map((v, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
              <Input
                aria-label={`Size ${i + 1} name`}
                placeholder="e.g. Medium (6 inch)"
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
            size="sm"
            onClick={() => setVariants((all) => [...all, { name: "", price: "", comparePrice: "", stock: "0" }])}
          >
            <Plus data-icon="inline-start" />
            Add a size
          </Button>
        </section>
      )}

      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        <ButtonSpinner pending={pending} />
        {pending ? "Saving…" : productId ? "Send changes for review" : "Send for review"}
      </Button>
    </form>
  );
}
