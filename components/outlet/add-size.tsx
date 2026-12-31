"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { SideSheet } from "@/components/shared/side-sheet";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addOutletVariant } from "@/lib/actions/outlet";
import { errorText } from "@/lib/user-error";

const EMPTY = { name: "", price: "", shopPrice: "", stock: "" };

/** Add a size to one of the shop's own products. */
export function AddSize({ slug, productId, channel }: { slug: string; productId: string; channel: string }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const field = (key: keyof typeof EMPTY, label: string, props?: React.ComponentProps<typeof Input>) => (
    <div className="space-y-2">
      <Label htmlFor={`size-${key}`}>{label}</Label>
      <Input id={`size-${key}`} className="h-12" autoComplete="off" value={f[key]} onChange={(e) => setF((v) => ({ ...v, [key]: e.target.value }))} {...props} />
    </div>
  );
  return (
    <SideSheet
      open={open}
      dirty={JSON.stringify(f) !== JSON.stringify(EMPTY)}
      busy={pending}
      onOpenChange={(next) => {
        setOpen(next);
        setF(EMPTY);
        setError(null);
      }}
      trigger={
        <Button variant="outline" className="h-11 md:h-9">
          <Plus data-icon="inline-start" aria-hidden />
          Add a size
        </Button>
      }
      title="Add a size"
      description="It goes on sale straight away if the product is live."
    >
      <form
        className="flex flex-1 flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            try {
              await addOutletVariant(slug, productId, {
                name: f.name,
                price: Number(f.price),
                shopPrice: f.shopPrice ? Number(f.shopPrice) : null,
                stock: Number(f.stock || 0),
              });
              toast.success("Size added");
              setOpen(false);
              setF(EMPTY);
              router.refresh();
            } catch (e) {
              setError(errorText(e, "Couldn't add the size"));
            }
          });
        }}
      >
        {field("name", "Size", { placeholder: "e.g. Medium (6 inch)", required: true })}
        {field("price", channel === "SHOP" ? "Shop price (₹)" : "Online price (₹)", { inputMode: "decimal", required: true })}
        {channel === "BOTH" && field("shopPrice", "Shop price (₹)", { inputMode: "decimal", placeholder: "Leave empty to use the online price" })}
        {field("stock", "How many you have", { inputMode: "numeric", placeholder: "0" })}
        <div className="mt-auto space-y-3">
          {error && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="h-12 w-full" disabled={pending} aria-busy={pending}>
            <ButtonSpinner pending={pending} />
            {pending ? "Adding…" : "Add this size"}
          </Button>
        </div>
      </form>
    </SideSheet>
  );
}
