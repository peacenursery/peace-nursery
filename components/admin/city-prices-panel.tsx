"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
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
import { errorText } from "@/lib/user-error";

type Row = { id: string; name: string; nationalPrice: number; byMarket: Record<string, number> };

/**
 * A platform product's price per city. Blank means the city pays the
 * national price. Saving a row records a new price from now on; the old one
 * stays in the history.
 */
export function CityPricesPanel({
  markets,
  variants,
}: {
  markets: { id: string; name: string }[];
  variants: Row[];
}) {
  const initial = Object.fromEntries(
    variants.map((v) => [
      v.id,
      Object.fromEntries(markets.map((m) => [m.id, v.byMarket[m.id]?.toString() ?? ""])),
    ])
  );
  const [values, setValues] = useState<Record<string, Record<string, string>>>(initial);
  const [savingRow, setSavingRow] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const router = useRouter();

  if (markets.length === 0) {
    return (
      <Panel title="City prices">
        <p className="text-sm text-muted-foreground">
          No markets yet. Add one under Markets to price this product per city.
        </p>
      </Panel>
    );
  }

  function saveRow(variant: Row) {
    const changed = markets.filter(
      (m) => (values[variant.id][m.id] ?? "") !== (initial[variant.id][m.id] ?? "")
    );
    if (changed.length === 0) return;

    setSavingRow(variant.id);
    startTransition(async () => {
      try {
        for (const market of changed) {
          const raw = values[variant.id][market.id].trim();
          await setMarketPrice(variant.id, market.id, raw === "" ? null : Number(raw));
        }
        toast.success(`${variant.name}: city prices saved`);
        router.refresh();
      } catch (error) {
        toast.error(errorText(error, "Could not save prices"));
      } finally {
        setSavingRow(null);
      }
    });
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
              <TableHead>Variant</TableHead>
              <TableHead className="text-right">National</TableHead>
              {markets.map((m) => (
                <TableHead key={m.id}>{m.name} (₹)</TableHead>
              ))}
              <TableHead className="w-[1%]" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {variants.map((variant) => (
              <TableRow key={variant.id}>
                <TableCell className="font-medium">{variant.name}</TableCell>
                <TableCell className="text-right tabular-nums">₹{variant.nationalPrice}</TableCell>
                {markets.map((m) => (
                  <TableCell key={m.id}>
                    <Input
                      aria-label={`${variant.name} price in ${m.name}`}
                      inputMode="decimal"
                      className="w-28"
                      value={values[variant.id][m.id]}
                      placeholder={String(variant.nationalPrice)}
                      onChange={(e) =>
                        setValues((all) => ({
                          ...all,
                          [variant.id]: { ...all[variant.id], [m.id]: e.target.value.replace(/[^\d.]/g, "") },
                        }))
                      }
                    />
                  </TableCell>
                ))}
                <TableCell>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => saveRow(variant)}
                    disabled={savingRow !== null}
                    aria-busy={savingRow === variant.id}
                  >
                    <ButtonSpinner pending={savingRow === variant.id} />
                    Save
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Panel>
  );
}
