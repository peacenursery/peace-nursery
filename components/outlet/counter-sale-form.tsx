"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Minus, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ButtonSpinner } from "@/components/ui/loaders";
import { recordCounterSale, voidCounterSale } from "@/lib/actions/counter-sales";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { errorText } from "@/lib/user-error";

export type CounterItem = { variantId: string; label: string; sku: string; available: number; price: number };
type Line = CounterItem & { quantity: number; unitPrice: string };

const MODES = [
  { value: "CASH", label: "Cash" },
  { value: "UPI", label: "UPI" },
  { value: "CARD", label: "Card" },
  { value: "OTHER", label: "Other" },
] as const;

const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/**
 * The till: find an item by name or SKU, tap it in, set how many, record.
 * Every item comes off the shelf count the moment the sale is saved.
 *
 * ponytail: every stocked line is sent to the browser and filtered here;
 * fine to a few thousand lines, move to a server search beyond that.
 */
export function CounterSaleForm({ slug, items }: { slug: string; items: CounterItem[] }) {
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [mode, setMode] = useState<(typeof MODES)[number]["value"]>("CASH");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const findRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return items.filter((i) => i.label.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q)).slice(0, 8);
  }, [items, query]);

  function add(item: CounterItem) {
    setLines((ls) => {
      const at = ls.findIndex((l) => l.variantId === item.variantId);
      if (at < 0) return [...ls, { ...item, quantity: 1, unitPrice: String(item.price) }];
      return ls.map((l, i) => (i === at ? { ...l, quantity: Math.min(l.quantity + 1, l.available) } : l));
    });
    setQuery("");
    findRef.current?.focus();
  }

  const setLine = (id: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.variantId === id ? { ...l, ...patch } : l)));
  const total = lines.reduce((n, l) => n + l.quantity * (Number(l.unitPrice) || 0), 0);
  const over = lines.find((l) => l.quantity > l.available);

  function submit() {
    if (lines.length === 0) return void toast.info("Add what was sold first");
    if (over) return void toast.error(`Only ${over.available} of ${over.label} on the shelf`);
    start(async () => {
      try {
        const sale = await recordCounterSale(slug, {
          items: lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity, unitPrice: Number(l.unitPrice) || 0 })),
          paymentMode: mode,
          ...(customerName.trim() ? { customerName: customerName.trim() } : {}),
          ...(customerPhone.trim() ? { customerPhone: customerPhone.trim() } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
        });
        toast.success(`Recorded CS-${sale.number}. Stock updated.`);
        setLines([]);
        setCustomerName("");
        setCustomerPhone("");
        setNote("");
        router.refresh();
        findRef.current?.focus();
      } catch (error) {
        toast.error(errorText(error, "Could not record the sale"));
      }
    });
  }

  return (
    <div className="grid gap-0 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-4 p-5">
        <div className="relative">
          <Label htmlFor="counter-find" className="sr-only">
            Find an item
          </Label>
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            id="counter-find"
            ref={findRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && matches[0]) {
                e.preventDefault();
                if (matches[0].available > 0) add(matches[0]);
              }
            }}
            placeholder="Type a plant, pot or SKU, then Enter"
            className="h-11 pl-9 md:pl-9"
            autoComplete="off"
          />
          {matches.length > 0 && (
            <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-auto rounded-xl border bg-popover p-1 shadow-lg" role="listbox">
              {matches.map((m) => (
                <li key={m.variantId}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    disabled={m.available <= 0}
                    onClick={() => add(m)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-pn-sage-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{m.label}</span>
                      <span className="font-mono text-xs text-muted-foreground">{m.sku}</span>
                    </span>
                    <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                      {rupees(m.price)}
                      <br />
                      {m.available > 0 ? `${m.available} on shelf` : "Out of stock"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {lines.length === 0 ? (
          <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            Nothing added yet. Find what was sold above; each item comes off your shelf count when you record the sale.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[36rem] text-sm">
              <thead className="bg-pn-neutral-50 text-left text-xs text-pn-neutral-650">
                <tr>
                  <th className="px-3 py-2 font-medium">Item</th>
                  <th className="px-3 py-2 font-medium">How many</th>
                  <th className="px-3 py-2 font-medium">Price each</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {lines.map((l) => (
                  <tr key={l.variantId}>
                    <td className="px-3 py-2">
                      <p className="font-medium">{l.label}</p>
                      <p className={cn("text-xs", l.quantity > l.available ? "font-medium text-destructive" : "text-muted-foreground")}>
                        {l.available} on shelf{l.quantity > l.available ? " — not enough" : ""}
                      </p>
                    </td>
                    <td className="px-3 py-2">
                      <div className="inline-flex items-center rounded-lg border">
                        <button
                          type="button"
                          aria-label={`One fewer ${l.label}`}
                          className="grid size-9 place-items-center hover:bg-pn-sage-100"
                          onClick={() => setLine(l.variantId, { quantity: Math.max(1, l.quantity - 1) })}
                        >
                          <Minus className="size-3.5" aria-hidden />
                        </button>
                        <input
                          aria-label={`How many ${l.label}`}
                          inputMode="numeric"
                          value={l.quantity}
                          onChange={(e) => setLine(l.variantId, { quantity: Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1) })}
                          className="h-9 w-12 border-x bg-transparent text-center tabular-nums outline-none"
                        />
                        <button
                          type="button"
                          aria-label={`One more ${l.label}`}
                          className="grid size-9 place-items-center hover:bg-pn-sage-100"
                          onClick={() => setLine(l.variantId, { quantity: l.quantity + 1 })}
                        >
                          <Plus className="size-3.5" aria-hidden />
                        </button>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        aria-label={`Price each, ${l.label}`}
                        inputMode="decimal"
                        value={l.unitPrice}
                        onChange={(e) => setLine(l.variantId, { unitPrice: e.target.value.replace(/[^\d.]/g, "") })}
                        className="h-9 w-24"
                      />
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{rupees(l.quantity * (Number(l.unitPrice) || 0))}</td>
                    <td className="px-1 py-2">
                      <button
                        type="button"
                        aria-label={`Remove ${l.label}`}
                        className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-pn-sage-100 hover:text-foreground"
                        onClick={() => setLines((ls) => ls.filter((x) => x.variantId !== l.variantId))}
                      >
                        <X className="size-4" aria-hidden />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="space-y-4 border-t bg-pn-neutral-50/60 p-5 lg:border-t-0 lg:border-l">
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Paid by</legend>
          <div className="grid grid-cols-4 gap-1 rounded-xl border bg-background p-1">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                aria-pressed={mode === m.value}
                onClick={() => setMode(m.value)}
                className={cn(
                  "h-9 rounded-lg text-sm transition-colors",
                  mode === m.value ? "bg-primary font-semibold text-primary-foreground" : "hover:bg-pn-sage-100"
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="space-y-1.5">
          <Label htmlFor="counter-name">Customer (optional)</Label>
          <Input id="counter-name" value={customerName} maxLength={120} onChange={(e) => setCustomerName(e.target.value)} placeholder="Name" />
          <Input
            aria-label="Customer phone (optional)"
            value={customerPhone}
            maxLength={20}
            inputMode="tel"
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder="Phone"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="counter-note">Note (optional)</Label>
          <Input id="counter-note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="e.g. bulk order for a school" />
        </div>
        <div className="flex items-baseline justify-between border-t pt-4">
          <span className="text-sm text-muted-foreground">
            {lines.reduce((n, l) => n + l.quantity, 0)} item{lines.reduce((n, l) => n + l.quantity, 0) === 1 ? "" : "s"}
          </span>
          <span className="text-2xl font-bold tabular-nums">{rupees(total)}</span>
        </div>
        <Button className="h-11 w-full" onClick={submit} disabled={pending || lines.length === 0} aria-busy={pending}>
          <ButtonSpinner pending={pending} />
          Record sale
        </Button>
      </div>
    </div>
  );
}

/** Undo a sale typed by mistake: the items go back on the shelf. */
export function VoidSaleButton({ slug, saleId, number }: { slug: string; saleId: string; number: number }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="sm">Void</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Void CS-{number}?</DialogTitle>
          <DialogDescription>Its items go back on your shelf count. The sale stays in the list, marked voided.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor={`void-${saleId}`}>Why</Label>
          <Input id={`void-${saleId}`} value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="e.g. entered twice" />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Keep it
          </Button>
          <Button
            variant="destructive"
            disabled={pending || reason.trim().length < 3}
            onClick={() =>
              start(async () => {
                try {
                  await voidCounterSale(slug, saleId, reason);
                  toast.success(`CS-${number} voided. Stock is back.`);
                  setOpen(false);
                  router.refresh();
                } catch (error) {
                  toast.error(errorText(error, "Could not void it"));
                }
              })
            }
          >
            <ButtonSpinner pending={pending} />
            Void sale
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
