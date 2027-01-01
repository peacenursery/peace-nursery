"use client";

import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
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
import { SearchInput } from "@/components/admin/search-input";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { UnsavedGuard } from "@/components/shared/unsaved-guard";
import { errorText } from "@/lib/user-error";

type Line = {
  variantId: string;
  label: string;
  /** Free to sell. */
  available: number;
  reserved: number;
  /** Paid for, not out the door yet: in neither column above, still on the shelf. */
  committed?: number;
  stale: boolean;
  low: boolean;
  listingStatus: string;
  codEnabled: boolean;
};

/** Held for orders: reserved at checkout, or paid and not out the door yet. */
const heldOf = (l: Line) => l.reserved + (l.committed ?? 0);
/** Everything physically here: held plus free to sell. */
const shelfOf = (l: Line) => heldOf(l) + l.available;

/**
 * Count the shelf (PRD §5.1 rules 9–10): type what's physically there, then
 * one "Save changes" saves every edited line. What's held for orders stays
 * held; the rest becomes free to sell. Each save sends the free count the
 * screen showed, so a line that changed meanwhile asks for a recount. Owners
 * and managers also choose which products take cash on delivery.
 */
export function StockTable({
  slug,
  lines,
  canSetCod,
  outletCod,
  heads,
  searchable = true,
}: {
  slug: string;
  lines: Line[];
  /** Sortable <th>s for Item, Held and Free to sell, built by the page. */
  heads?: { item: ReactNode; held: ReactNode; free: ReactNode };
  /** Search box (writes ?search=); off where the page doesn't read it. */
  searchable?: boolean;
  /** Owners and managers decide COD; staff see it read-only. */
  canSetCod: boolean;
  /** The outlet-wide COD switch: off, nothing here takes cash anyway. */
  outletCod: boolean;
}) {
  // Only what was typed: a line that changes on the server meanwhile isn't an edit.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const countOf = (l: Line) => typed[l.variantId] ?? String(shelfOf(l));
  const [busy, setBusy] = useState<string | null>(null);
  const dirty = lines.filter((l) => countOf(l) !== String(shelfOf(l)) && countOf(l) !== "");
  const shown = lines;

  function saveAll() {
    setBusy("all");
    startTransition(async () => {
      let saved = 0;
      const failed: string[] = [];
      const short: string[] = [];
      for (const l of dirty) {
        try {
          const r = await setOutletStock(slug, l.variantId, Number(countOf(l)), l.available);
          saved++;
          setTyped(({ [l.variantId]: _, ...rest }) => rest);
          if (r.short) short.push(`${l.label}: ${r.short} short of what's held for orders`);
        } catch (error) {
          failed.push(`${l.label}: ${errorText(error, "not saved")}`);
        }
      }
      setBusy(null);
      if (saved) toast.success(`${saved} line${saved === 1 ? "" : "s"} saved`);
      if (failed.length) toast.error(failed[0]);
      if (short.length) toast.warning(`${short[0]}. Those orders can't all be filled from here.`);
      router.refresh();
    });
  }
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
        toast.error(errorText(error, "Could not save"));
      } finally {
        setBusy(null);
      }
    });
  }

  return (
    <div>
      <UnsavedGuard dirty={dirty.length > 0} />
      <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
        {searchable && <SearchInput placeholder="Find a plant, size or SKU" label="Find a stock line" className="w-full sm:w-72" />}
        <span className="ml-auto text-sm text-muted-foreground" aria-live="polite">
          {dirty.length ? `${dirty.length} change${dirty.length === 1 ? "" : "s"} not saved` : "Type a count to change it"}
        </span>
        {dirty.length > 0 && (
          <Button
            variant="ghost"
            className="h-11 md:h-8"
            disabled={busy !== null}
            onClick={() => setTyped({})}
          >
            Undo
          </Button>
        )}
        <Button className="h-11 md:h-8" disabled={busy !== null || dirty.length === 0} onClick={saveAll}>
          <ButtonSpinner pending={busy === "all"} />
          {dirty.length > 1 ? `Save ${dirty.length} counts` : "Save count"}
        </Button>
      </div>
      <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            {heads?.item ?? <TableHead>Item</TableHead>}
            {heads?.held ?? <TableHead className="hidden text-right md:table-cell">Held for orders</TableHead>}
            {heads?.free ?? <TableHead className="hidden text-right md:table-cell">Free to sell</TableHead>}
            <TableHead className="hidden md:table-cell">On the shelf</TableHead>
            <TableHead className="hidden md:table-cell">Cash on delivery</TableHead>
            <TableHead className="hidden w-px md:table-cell" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                No line matches that search
              </TableCell>
            </TableRow>
          )}
          {shown.map((l) => {
            const held = heldOf(l);
            const changed = countOf(l) !== String(shelfOf(l));
            const shelf = (
              <span className="inline-flex items-center gap-2">
                <Input
                  aria-label={`${l.label} on the shelf`}
                  inputMode="numeric"
                  className={changed ? "w-24 border-pn-green-700 ring-1 ring-pn-green-700/30" : "w-24"}
                  value={countOf(l)}
                  onChange={(e) => setTyped((c) => ({ ...c, [l.variantId]: e.target.value.replace(/\D/g, "") }))}
                />
                {changed && countOf(l) !== "" && (
                  <span className="text-xs text-muted-foreground">{Math.max(0, Number(countOf(l)) - held)} free to sell</span>
                )}
              </span>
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
                    <span className="md:hidden">
                      {held > 0 ? `${held} held for orders · ` : ""}
                      {l.available} free to sell
                    </span>
                    <Link href={`/outlet/${slug}/stock/history?item=${l.variantId}`} className="underline-offset-2 hover:underline md:hidden">
                      History
                    </Link>
                  </span>
                  {/* Phones: the count, COD and Save sit under the name instead of off the right edge. */}
                  <div className="mt-3 flex flex-wrap items-center gap-3 md:hidden">
                    {shelf}
                    {cod}
                  </div>
                </TableCell>
                <TableCell className="hidden text-right tabular-nums md:table-cell">{held}</TableCell>
                <TableCell className="hidden text-right tabular-nums md:table-cell">{l.available}</TableCell>
                <TableCell className="hidden md:table-cell">{shelf}</TableCell>
                <TableCell className="hidden md:table-cell">{cod}</TableCell>
                <TableCell className="hidden pr-5 md:table-cell">
                  <Link
                    href={`/outlet/${slug}/stock/history?item=${l.variantId}`}
                    className="text-sm text-pn-neutral-650 underline-offset-2 hover:text-foreground hover:underline"
                  >
                    History
                  </Link>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      </div>
    </div>
  );
}

/** The whole shelf matches: the page's main action, in the page header like every other. */
export function ConfirmAllStockButton({ slug }: { slug: string }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" className="h-11 md:h-8">
          <CheckCheck data-icon="inline-start" />
          The shelf matches — confirm all
        </Button>
      }
      title="Does every count match the shelf?"
      confirm="Yes, confirm every line"
      cancel="Not yet"
      onConfirm={async () => {
        await confirmAllStock(slug);
        toast.success("Every line confirmed");
        router.refresh();
      }}
    >
      Every plant and size is marked as counted today, with the numbers shown here. Customers can order up to those numbers.
    </ConfirmDialog>
  );
}
