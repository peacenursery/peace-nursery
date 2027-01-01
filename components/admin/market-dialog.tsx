"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { EditSheet } from "@/components/shared/edit-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { saveMarket } from "@/lib/actions/markets";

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
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [pincodes, setPincodes] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [codEnabled, setCodEnabled] = useState(false);

  // Reset on open so a cancelled edit never leaves stale fields behind.
  const start = {
    name: market?.name ?? "",
    slug: market?.slug ?? "",
    pincodes: market?.pincodes.join(", ") ?? "",
    isActive: market?.isActive ?? true,
    codEnabled: market?.codEnabled ?? false,
  };
  function reset() {
    setName(start.name);
    setSlug(start.slug);
    setPincodes(start.pincodes);
    setIsActive(start.isActive);
    setCodEnabled(start.codEnabled);
  }

  async function save() {
    await saveMarket(market?.id ?? null, {
      name,
      slug: slug || name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""),
      pincodes: pincodes.split(/[\s,]+/).filter(Boolean),
      isActive,
      codEnabled,
    });
    return market ? "Market updated" : "Market added";
  }

  const formId = `market-${market?.id ?? "new"}`;

  return (
    <EditSheet
      trigger={
        <Button variant={market ? "outline" : "default"} className="h-11 md:h-8">
          {market ? (
            "Edit"
          ) : (
            <>
              <Plus data-icon="inline-start" />
              Add market
            </>
          )}
        </Button>
      }
      title={market ? `Edit ${market.name}` : "Add market"}
      description="A city whose customers pay its own price for platform products. Pincodes outside every market pay the national price."
      dirty={JSON.stringify({ name, slug, pincodes, isActive, codEnabled }) !== JSON.stringify(start)}
      reset={reset}
      save={save}
      label={market ? "Save changes" : "Add market"}
    >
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
    </EditSheet>
  );
}
