"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EditSheet } from "@/components/shared/edit-sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Panel } from "@/components/admin/page-header";
import { setMarketPrice } from "@/lib/actions/markets";
import { UserError } from "@/lib/user-error";

type Row = { id: string; name: string; nationalPrice: number; byMarket: Record<string, number> };

/**
 * A platform product's price per city. Blank means the city pays the
 * national price. Saving a size records a new price from now on; the old one
 * stays in the history.
 */
export function CityPricesPanel({
  markets,
  variants,
}: {
  markets: { id: string; name: string }[];
  variants: Row[];
}) {
  if (markets.length === 0) {
    return (
      <Panel title="City prices">
        <p className="text-sm text-muted-foreground">
          No markets yet. Add one under Markets to price this product per city.
        </p>
      </Panel>
    );
  }

  return (
    <Panel
      title="City prices"
      description="Blank pays the national price. Placed orders keep the price they were placed at."
      bodyClassName="p-0"
    >
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">Size</TableHead>
              <TableHead className="text-right">National</TableHead>
              {markets.map((m) => (
                <TableHead key={m.id} className="text-right">{m.name}</TableHead>
              ))}
              <TableHead className="w-[1%]" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {variants.map((variant) => (
              <TableRow key={variant.id}>
                <TableCell className="pl-5 font-medium">{variant.name}</TableCell>
                <TableCell className="text-right tabular-nums">₹{variant.nationalPrice}</TableCell>
                {markets.map((m) => (
                  <TableCell key={m.id} className="text-right tabular-nums">
                    {variant.byMarket[m.id] === undefined ? (
                      <span className="text-pn-neutral-650">Same</span>
                    ) : (
                      `₹${variant.byMarket[m.id]}`
                    )}
                  </TableCell>
                ))}
                <TableCell className="pr-5 text-right">
                  <CityPriceSheet markets={markets} variant={variant} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Panel>
  );
}

/** One size's price in each city. */
function CityPriceSheet({ markets, variant }: { markets: { id: string; name: string }[]; variant: Row }) {
  const initial = Object.fromEntries(markets.map((m) => [m.id, variant.byMarket[m.id]?.toString() ?? ""]));
  const [values, setValues] = useState(initial);
  const changed = markets.filter((m) => values[m.id] !== initial[m.id]);
  return (
    <EditSheet
      trigger={
        <Button variant="outline" className="h-11 md:h-8" aria-label={`Edit city prices of ${variant.name}`}>
          <Pencil data-icon="inline-start" aria-hidden />
          Edit
        </Button>
      }
      title={`City prices: ${variant.name}`}
      description={`Leave a city empty to charge the national price, ₹${variant.nationalPrice}. New orders only.`}
      dirty={changed.length > 0}
      disabled={changed.length === 0}
      reset={() => setValues(initial)}
      label="Save city prices"
      save={async () => {
        const wrong = changed.find((m) => values[m.id] !== "" && !(Number(values[m.id]) > 0));
        if (wrong) throw new UserError(`Enter a price for ${wrong.name}, or leave it empty`);
        for (const m of changed) await setMarketPrice(variant.id, m.id, values[m.id] === "" ? null : Number(values[m.id]));
        return `${variant.name}: city prices saved`;
      }}
    >
      {markets.map((m) => (
        <div key={m.id} className="space-y-2">
          <Label htmlFor={`city-${variant.id}-${m.id}`}>{m.name} (₹)</Label>
          <Input
            id={`city-${variant.id}-${m.id}`}
            className="h-12"
            inputMode="decimal"
            autoComplete="off"
            placeholder={`${variant.nationalPrice}, the national price`}
            value={values[m.id]}
            onChange={(e) => setValues((all) => ({ ...all, [m.id]: e.target.value.replace(/[^\d.]/g, "") }))}
          />
        </div>
      ))}
    </EditSheet>
  );
}
