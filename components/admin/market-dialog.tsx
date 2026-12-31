"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { saveMarket } from "@/lib/actions/markets";
import { errorText } from "@/lib/user-error";

type Market = {
  id: string;
  name: string;
  slug: string;
  pincodes: string[];
  isActive: boolean;
  codEnabled: boolean;
};

/** Add a pricing market (a city and its pincodes), or edit one. */
export function MarketDialog({ market }: { market?: Market }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [pincodes, setPincodes] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [codEnabled, setCodEnabled] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  // Reset on open so a cancelled edit never leaves stale fields behind.
  function onOpenChange(next: boolean) {
    if (next) {
      setName(market?.name ?? "");
      setSlug(market?.slug ?? "");
      setPincodes(market?.pincodes.join(", ") ?? "");
      setIsActive(market?.isActive ?? true);
      setCodEnabled(market?.codEnabled ?? false);
    }
    setOpen(next);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        await saveMarket(market?.id ?? null, {
          name,
          slug: slug || name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""),
          pincodes: pincodes.split(/[\s,]+/).filter(Boolean),
          isActive,
          codEnabled,
        });
        toast.success(market ? "Market updated" : "Market added");
        setOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(errorText(error, "Could not save the market"));
      }
    });
  }

  const formId = `market-${market?.id ?? "new"}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button variant={market ? "outline" : "default"} size="sm" />}>
        {market ? (
          "Edit"
        ) : (
          <>
            <Plus data-icon="inline-start" />
            Add market
          </>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{market ? `Edit ${market.name}` : "Add market"}</DialogTitle>
          <DialogDescription>
            A city whose customers pay its own price for platform products.
            Pincodes outside every market pay the national price.
          </DialogDescription>
        </DialogHeader>
        <form id={formId} onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor={`${formId}-name`}>City</Label>
              <Input id={`${formId}-name`} value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${formId}-slug`}>Slug</Label>
              <Input id={`${formId}-slug`} value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="ranchi" />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${formId}-pins`}>Pincodes</Label>
            <Textarea
              id={`${formId}-pins`}
              value={pincodes}
              onChange={(e) => setPincodes(e.target.value)}
              rows={4}
              placeholder="834001, 834002, 834008"
              required
            />
          </div>
          <label className="flex items-center gap-2.5 text-sm">
            <Checkbox checked={isActive} onCheckedChange={(checked: boolean) => setIsActive(checked)} />
            Prices apply
          </label>
          <label className="flex items-center gap-2.5 text-sm">
            <Checkbox checked={codEnabled} onCheckedChange={(checked: boolean) => setCodEnabled(checked)} />
            Cash on delivery (where the outlet takes it too)
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending} aria-busy={pending}>
              <ButtonSpinner pending={pending} />
              {pending ? "Saving…" : "Save"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
