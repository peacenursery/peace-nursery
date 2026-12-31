"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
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
import { addOutletVariant, setOutletProductPrice } from "@/lib/actions/outlet";
import { errorText } from "@/lib/user-error";

type Row = { id: string; name: string; price: number; comparePrice: number | null; stock: number };

/**
 * Prices of an outlet's own product. They are the outlet's to set, so a
 * change applies at once (stock lives on the Stock page).
 */
export function OutletVariantEditor({ slug, productId, variants }: { slug: string; productId: string; variants: Row[] }) {
  const [prices, setPrices] = useState(() =>
    Object.fromEntries(variants.map((v) => [v.id, { price: String(v.price), compare: v.comparePrice?.toString() ?? "" }]))
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [added, setAdded] = useState({ name: "", price: "", stock: "" });
  const [, startTransition] = useTransition();
  const router = useRouter();

  function save(id: string) {
    setBusy(id);
    startTransition(async () => {
      try {
        await setOutletProductPrice(slug, {
          variantId: id,
          price: Number(prices[id].price),
          comparePrice: prices[id].compare ? Number(prices[id].compare) : null,
        });
        toast.success("Price saved");
        router.refresh();
      } catch (error) {
        toast.error(errorText(error, "Could not save the price"));
      } finally {
        setBusy(null);
      }
    });
  }

  function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy("new");
    startTransition(async () => {
      try {
        await addOutletVariant(slug, productId, {
          name: added.name,
          price: Number(added.price),
          stock: Number(added.stock || 0),
        });
        setAdded({ name: "", price: "", stock: "" });
        toast.success("Size added");
        router.refresh();
      } catch (error) {
        toast.error(errorText(error, "Could not add the size"));
      } finally {
        setBusy(null);
      }
    });
  }

  return (
    <div className="space-y-4">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Size</TableHead>
            <TableHead>Price (₹)</TableHead>
            <TableHead>MRP (₹)</TableHead>
            <TableHead className="text-right">In stock</TableHead>
            <TableHead className="w-[1%]" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {variants.map((v) => (
            <TableRow key={v.id}>
              <TableCell className="font-medium">{v.name}</TableCell>
              <TableCell>
                <Input
                  aria-label={`${v.name} price`}
                  inputMode="decimal"
                  className="w-28"
                  value={prices[v.id].price}
                  onChange={(e) => setPrices((p) => ({ ...p, [v.id]: { ...p[v.id], price: e.target.value } }))}
                />
              </TableCell>
              <TableCell>
                <Input
                  aria-label={`${v.name} MRP`}
                  inputMode="decimal"
                  className="w-28"
                  value={prices[v.id].compare}
                  onChange={(e) => setPrices((p) => ({ ...p, [v.id]: { ...p[v.id], compare: e.target.value } }))}
                />
              </TableCell>
              <TableCell className="text-right tabular-nums">{v.stock}</TableCell>
              <TableCell>
                <Button variant="outline" className="h-11 md:h-8" onClick={() => save(v.id)} disabled={busy !== null}>
                  <ButtonSpinner pending={busy === v.id} />
                  Save
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <form onSubmit={add} className="flex flex-wrap items-end gap-2">
        <Input
          aria-label="New size name"
          placeholder="New size"
          className="w-48"
          value={added.name}
          onChange={(e) => setAdded((a) => ({ ...a, name: e.target.value }))}
          required
        />
        <Input
          aria-label="New size price"
          placeholder="Price ₹"
          inputMode="decimal"
          className="w-28"
          value={added.price}
          onChange={(e) => setAdded((a) => ({ ...a, price: e.target.value }))}
          required
        />
        <Input
          aria-label="New size stock"
          placeholder="Stock"
          inputMode="numeric"
          className="w-24"
          value={added.stock}
          onChange={(e) => setAdded((a) => ({ ...a, stock: e.target.value.replace(/\D/g, "") }))}
        />
        <Button type="submit" variant="outline" className="h-11 md:h-8" disabled={busy !== null}>
          <ButtonSpinner pending={busy === "new"} />
          Add size
        </Button>
      </form>
    </div>
  );
}
