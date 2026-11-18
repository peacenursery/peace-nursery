"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Switch } from "@/components/ui/switch";
import { confirmAllStock, setOutletStock, setProductCod } from "@/lib/actions/outlet";

type Line = {
  variantId: string;
  label: string;
  available: number;
  reserved: number;
  stale: boolean;
  low: boolean;
  listingStatus: string;
  codEnabled: boolean;
};

/**
 * Count the shelf, line by line or all at once (PRD §5.1 rules 9–10), and —
 * for owners and managers — choose which products take cash on delivery.
 */
export function StockTable({
  slug,
  lines,
  canSetCod,
  outletCod,
}: {
  slug: string;
  lines: Line[];
  /** Owners and managers decide COD; staff see it read-only. */
  canSetCod: boolean;
  /** The outlet-wide COD switch: off, nothing here takes cash anyway. */
  outletCod: boolean;
}) {
  const [counts, setCounts] = useState(() => Object.fromEntries(lines.map((l) => [l.variantId, String(l.available)])));
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const router = useRouter();

  function run(key: string, task: () => Promise<unknown>, done: string) {
    setBusy(key);
    startTransition(async () => {
      try {
        await task();
        toast.success(done);
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not save");
      } finally {
        setBusy(null);
      }
    });
  }

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Item</TableHead>
            <TableHead className="hidden text-right md:table-cell">Held for orders</TableHead>
            <TableHead className="hidden md:table-cell">On the shelf</TableHead>
            <TableHead className="hidden md:table-cell">Cash on delivery</TableHead>
            <TableHead className="hidden w-[1%] md:table-cell" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.map((l) => {
            const shelf = (
              <Input
                aria-label={`${l.label} on the shelf`}
                inputMode="numeric"
                className="w-24"
                value={counts[l.variantId]}
                onChange={(e) => setCounts((c) => ({ ...c, [l.variantId]: e.target.value.replace(/\D/g, "") }))}
              />
            );
            const cod = (
              <label className="inline-flex items-center gap-2 text-sm">
                <Switch
                  checked={l.codEnabled}
                  disabled={!canSetCod || busy !== null}
                  aria-label={`Take cash on delivery for ${l.label}`}
                  onCheckedChange={(on) =>
                    run(
                      `cod:${l.variantId}`,
                      () => setProductCod(slug, l.variantId, on),
                      on ? `${l.label}: cash on delivery on` : `${l.label}: online payment only`
                    )
                  }
                />
                <span className={outletCod ? "" : "text-muted-foreground line-through"}>{l.codEnabled ? "COD" : "Online only"}</span>
              </label>
            );
            const save = (
              <Button
                variant="outline"
                className="h-11 md:h-8"
                disabled={busy !== null}
                onClick={() =>
                  run(
                    l.variantId,
                    () => setOutletStock(slug, l.variantId, Number(counts[l.variantId] || 0)),
                    `${l.label}: saved`
                  )
                }
              >
                <ButtonSpinner pending={busy === l.variantId} />
                Save
              </Button>
            );
            return (
              <TableRow key={l.variantId}>
                <TableCell className="whitespace-normal">
                  <span className="font-medium">{l.label}</span>
                  <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                    {l.listingStatus !== "APPROVED" && <span>Not sellable yet ({l.listingStatus.toLowerCase()})</span>}
                    {l.stale && (
                      <span className="inline-flex items-center gap-1">
                        <AlertTriangle className="size-3" aria-hidden /> Not counted in 3 days
                      </span>
                    )}
                    {l.low && <span>Running low</span>}
                    {l.reserved > 0 && <span className="md:hidden">{l.reserved} held for orders</span>}
                  </span>
                  {/* Phones: the count, COD and Save sit under the name instead of off the right edge. */}
                  <div className="mt-3 flex flex-wrap items-center gap-3 md:hidden">
                    {shelf}
                    {save}
                    {cod}
                  </div>
                </TableCell>
                <TableCell className="hidden text-right tabular-nums md:table-cell">{l.reserved}</TableCell>
                <TableCell className="hidden md:table-cell">{shelf}</TableCell>
                <TableCell className="hidden md:table-cell">{cod}</TableCell>
                <TableCell className="hidden md:table-cell">{save}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/** The whole shelf matches: the page's main action, in the page header like every other. */
export function ConfirmAllStockButton({ slug }: { slug: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <Button
      variant="outline"
      className="h-11 md:h-8"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          try {
            await confirmAllStock(slug);
            toast.success("Every line confirmed");
            router.refresh();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not save");
          }
        })
      }
    >
      {pending ? <ButtonSpinner pending /> : <CheckCheck data-icon="inline-start" />}
      The shelf matches — confirm all
    </Button>
  );
}
