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
import { confirmAllStock, setOutletStock } from "@/lib/actions/outlet";

type Line = {
  variantId: string;
  label: string;
  available: number;
  reserved: number;
  stale: boolean;
  low: boolean;
  listingStatus: string;
};

/** Count the shelf, line by line or all at once (PRD §5.1 rules 9–10). */
export function StockTable({ slug, lines }: { slug: string; lines: Line[] }) {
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
    <div className="space-y-3">
      <Button
        variant="outline"
        onClick={() => run("all", () => confirmAllStock(slug), "Every line confirmed")}
        disabled={busy !== null}
      >
        {busy === "all" ? <ButtonSpinner pending /> : <CheckCheck data-icon="inline-start" />}
        The shelf matches — confirm all
      </Button>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Item</TableHead>
              <TableHead className="text-right">Held for orders</TableHead>
              <TableHead>On the shelf</TableHead>
              <TableHead className="w-[1%]" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l) => (
              <TableRow key={l.variantId}>
                <TableCell>
                  <span className="font-medium">{l.label}</span>
                  <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                    {l.listingStatus !== "APPROVED" && <span>Not sellable yet ({l.listingStatus.toLowerCase()})</span>}
                    {l.stale && (
                      <span className="inline-flex items-center gap-1">
                        <AlertTriangle className="size-3" aria-hidden /> Not counted in 3 days
                      </span>
                    )}
                    {l.low && <span>Running low</span>}
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">{l.reserved}</TableCell>
                <TableCell>
                  <Input
                    aria-label={`${l.label} on the shelf`}
                    inputMode="numeric"
                    className="w-24"
                    value={counts[l.variantId]}
                    onChange={(e) => setCounts((c) => ({ ...c, [l.variantId]: e.target.value.replace(/\D/g, "") }))}
                  />
                </TableCell>
                <TableCell>
                  <Button
                    size="sm"
                    variant="outline"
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
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
