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
import { ItemThumb } from "@/components/shared/item-thumb";
import { cn } from "@/lib/utils";
import { errorText } from "@/lib/user-error";

export type CounterItem = { variantId: string; label: string; sku: string; available: number; price: number; image: string | null; group: string };
type Line = CounterItem & { quantity: number; unitPrice: string };

const MODES = [
  { value: "CASH", label: "Cash" },
  { value: "UPI", label: "UPI" },
  { value: "CARD", label: "Card" },
  { value: "OTHER", label: "Other" },
] as const;

/** Tiles before "Show all": enough to fill the screen. */
const TILES = 24;

const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/**
 * The till: tap a tile (or find it by name or SKU), set how many, take the
 * money. The bill sits beside the tiles, under them on a phone.
 * Every item comes off the shelf count the moment the sale is saved.
 *
 * ponytail: every stocked line is sent to the browser and filtered here;
 * fine to a few thousand lines, move to a server search beyond that.
 */
export function CounterSaleForm({
  slug,
  items,
  cart,
}: {
  slug: string;
  items: CounterItem[];
  /** The customer's own cart, opened by its code: starts the bill off. */
  cart?: { code: string; lines: Array<{ variantId: string; quantity: number; price: number }> };
}) {
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<Line[]>(() =>
    (cart?.lines ?? []).flatMap((l) => {
      const item = items.find((i) => i.variantId === l.variantId);
      return item ? [{ ...item, quantity: l.quantity, unitPrice: String(l.price) }] : [];
    })
  );
  const [mode, setMode] = useState<(typeof MODES)[number]["value"]>("CASH");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const findRef = useRef<HTMLInputElement>(null);

  const groups = useMemo(() => [...new Set(items.map((i) => i.group))].sort(), [items]);
  const [group, setGroup] = useState("");
  const [all, setAll] = useState(false);
  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((i) => (!group || i.group === group) && (!q || i.label.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q)))
      .sort((a, b) => Number(b.available > 0) - Number(a.available > 0));
  }, [items, query, group]);
  const shown = all ? found : found.slice(0, TILES);
  const units = lines.reduce((n, l) => n + l.quantity, 0);

  function add(item: CounterItem) {
    setLines((ls) => {
      const at = ls.findIndex((l) => l.variantId === item.variantId);
      if (at < 0) return [...ls, { ...item, quantity: 1, unitPrice: String(item.price) }];
      return ls.map((l, i) => (i === at ? { ...l, quantity: Math.min(l.quantity + 1, l.available) } : l));
    });
    setQuery("");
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
          ...(cart ? { shopCartCode: cart.code } : {}),
          ...(customerName.trim() ? { customerName: customerName.trim() } : {}),
          ...(customerPhone.trim() ? { customerPhone: customerPhone.trim() } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
        });
        toast.success(`Recorded CS-${sale.number}. Stock updated.`);
        setLines([]);
        setCustomerName("");
        setCustomerPhone("");
        setNote("");
        if (cart) return router.push(`/outlet/${slug}/sales`);
        router.refresh();
        findRef.current?.focus();
      } catch (error) {
        toast.error(errorText(error, "Could not record the sale"));
      }
    });
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_23rem]">
      <div className={cn("min-w-0 space-y-3", cart && "max-lg:order-last")}>
        <div className="relative">
          <Label htmlFor="counter-find" className="sr-only">
            Find an item
          </Label>
          <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            id="counter-find"
            ref={findRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && query.trim() && found[0]) {
                e.preventDefault();
                if (found[0].available > 0) add(found[0]);
              }
            }}
            placeholder="Type a plant, pot or SKU, then Enter"
            className="h-12 rounded-2xl bg-pn-ivory pl-10 md:h-12 md:pl-10"
            autoComplete="off"
          />
        </div>
        {groups.length > 1 && (
          <div role="group" aria-label="Kind" className="flex gap-2 max-sm:-mx-4 max-sm:overflow-x-auto max-sm:px-4 max-sm:[scrollbar-width:none] sm:flex-wrap">
            {["", ...groups].map((g) => (
              <button
                key={g || "all"}
                type="button"
                aria-pressed={group === g}
                onClick={() => setGroup(g)}
                className={cn(
                  "h-11 shrink-0 rounded-full border px-4 text-sm transition-colors",
                  group === g ? "border-primary bg-primary font-bold text-primary-foreground" : "border-pn-neutral-300 bg-pn-ivory font-semibold hover:border-pn-sage-400"
                )}
              >
                {g || "All"}
              </button>
            ))}
          </div>
        )}
        {found.length === 0 && <p className="rounded-3xl bg-pn-ivory px-5 py-10 text-center text-sm text-pn-neutral-650">Nothing matches that.</p>}
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
          {shown.map((m) => {
            const inBill = lines.find((l) => l.variantId === m.variantId)?.quantity ?? 0;
            const [name, size] = m.label.split(" — ");
            return (
              <li key={m.variantId}>
                <button
                  type="button"
                  disabled={m.available <= 0}
                  onClick={() => add(m)}
                  aria-label={`Add ${name}, ${size}, ${rupees(m.price)}${inBill ? `. ${inBill} on the bill` : ""}`}
                  className={cn(
                    "flex h-full w-full flex-col gap-2 rounded-3xl bg-pn-ivory p-2.5 text-left transition-shadow hover:shadow-pn-sm disabled:cursor-not-allowed disabled:opacity-55",
                    inBill > 0 && "ring-2 ring-primary"
                  )}
                >
                  <span className="relative w-full">
                    <ItemThumb src={m.image} className="aspect-[4/3] size-auto! w-full! rounded-2xl" sizes="(min-width: 1280px) 200px, 45vw" />
                    {inBill > 0 && <span className="absolute top-2 right-2 grid h-7 min-w-7 place-items-center rounded-full bg-primary px-2 text-sm font-bold text-primary-foreground">{inBill}</span>}
                  </span>
                  <span className="line-clamp-2 flex-1 px-1 text-sm leading-snug font-bold">{name}</span>
                  <span className="flex items-baseline justify-between gap-2 px-1 pb-1">
                    <span className="truncate text-xs text-pn-neutral-650">{m.available > 0 ? `${size} · ${m.available}` : "Sold out"}</span>
                    <span className="shrink-0 font-extrabold tracking-tight tabular-nums">{rupees(m.price)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {found.length > shown.length && (
          <Button variant="outline" className="h-11 w-full rounded-[0.875rem] bg-pn-ivory font-bold" onClick={() => setAll(true)}>
            Show all {found.length}
          </Button>
        )}
        {lines.length > 0 && (
          <a href="#counter-bill" className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-10 flex h-13 items-center justify-between rounded-2xl bg-pn-green-900 px-5 font-bold text-pn-neutral-0 shadow-pn-sm md:bottom-4 lg:hidden">
            <span>
              {units} item{units === 1 ? "" : "s"} · {rupees(total)}
            </span>
            See the bill
          </a>
        )}
      </div>

      <div id="counter-bill" className="scroll-mt-20 space-y-4 rounded-3xl bg-pn-ivory p-5 shadow-pn-xs lg:sticky lg:top-20">
        <h3 className="text-[1.0625rem] font-bold">The bill</h3>
        {lines.length === 0 ? (
          <p className="text-sm text-pn-neutral-650">Nothing on it yet. Tap what they&apos;re buying.</p>
        ) : (
          <ul className="divide-y divide-pn-neutral-200">
            {lines.map((l) => {
              const [name, size] = l.label.split(" — ");
              const over = l.quantity > l.available;
              return (
                <li key={l.variantId} className="space-y-2 py-3 first:pt-0">
                  <div className="flex items-start gap-3">
                    <ItemThumb src={l.image} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold">{name}</p>
                      <p className={cn("text-xs", over ? "font-semibold text-destructive" : "text-pn-neutral-650")}>{over ? `Only ${l.available} on the shelf` : size}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${l.label}`}
                      className="-mt-1 -mr-2 grid size-10 place-items-center rounded-xl text-pn-neutral-650 hover:bg-pn-sage-100 hover:text-foreground"
                      onClick={() => setLines((ls) => ls.filter((x) => x.variantId !== l.variantId))}
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="inline-flex items-center rounded-xl bg-pn-cream">
                      <button type="button" aria-label={`One fewer ${l.label}`} className="grid size-11 place-items-center rounded-xl hover:bg-pn-sage-100" onClick={() => setLine(l.variantId, { quantity: Math.max(1, l.quantity - 1) })}>
                        <Minus className="size-4" aria-hidden />
                      </button>
                      <input
                        aria-label={`How many ${l.label}`}
                        inputMode="numeric"
                        value={l.quantity}
                        onChange={(e) => setLine(l.variantId, { quantity: Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1) })}
                        className="h-11 w-9 bg-transparent text-center font-bold tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      />
                      <button type="button" aria-label={`One more ${l.label}`} className="grid size-11 place-items-center rounded-xl hover:bg-pn-sage-100" onClick={() => setLine(l.variantId, { quantity: l.quantity + 1 })}>
                        <Plus className="size-4" aria-hidden />
                      </button>
                    </div>
                    <span className="text-sm text-pn-neutral-650">× ₹</span>
                    <Input
                      aria-label={`Price each, ${l.label}`}
                      inputMode="decimal"
                      value={l.unitPrice}
                      onChange={(e) => setLine(l.variantId, { unitPrice: e.target.value.replace(/[^\d.]/g, "") })}
                      className="h-11 w-20 md:h-11"
                    />
                    <span className="ml-auto font-bold tabular-nums">{rupees(l.quantity * (Number(l.unitPrice) || 0))}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex items-baseline justify-between border-t border-pn-neutral-200 pt-4">
          <span className="text-sm font-semibold">
            {units} item{units === 1 ? "" : "s"} to pay
          </span>
          <span className="text-4xl font-extrabold tracking-[-0.03em] tabular-nums">{rupees(total)}</span>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Paid by</legend>
          <div className="grid grid-cols-4 gap-1 rounded-2xl bg-pn-cream p-1">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                aria-pressed={mode === m.value}
                onClick={() => setMode(m.value)}
                className={cn(
                  "h-11 rounded-xl text-sm transition-colors",
                  mode === m.value ? "bg-primary font-bold text-primary-foreground" : "font-semibold hover:bg-pn-sage-100"
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        </fieldset>
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-pn-green-700 underline-offset-4 hover:underline">Customer and note (optional)</summary>
          <div className="space-y-3 pt-2">
        <div className="space-y-1.5">
          <Label htmlFor="counter-name">Customer </Label>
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
          <Label htmlFor="counter-note">Note </Label>
          <Input id="counter-note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="e.g. bulk order for a school" />
        </div>
          </div>
        </details>
        <Button className="h-14 w-full rounded-[0.875rem] bg-pn-marigold text-base font-bold text-pn-charcoal hover:bg-pn-gold-500" onClick={submit} disabled={pending || lines.length === 0} aria-busy={pending}>
          <ButtonSpinner pending={pending} />
          {total > 0 ? `Take ${rupees(total)} and finish` : "Take the money and finish"}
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
          <Input id={`void-${saleId}`} aria-required="true" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="e.g. entered twice" />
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
