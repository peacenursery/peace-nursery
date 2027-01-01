"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { Check, Printer } from "lucide-react";
import { DeliveryActions } from "@/components/outlet/delivery-actions";
import { ItemThumb } from "@/components/shared/item-thumb";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type BagItem = { id: string; name: string; quantity: number; image: string | null };

/** What's in the bag, with a tick each when `onTick` is given. Ticks help whoever holds the bag: they aren't saved. */
export function BagList({ items, title, ticked = [], onTick }: { items: BagItem[]; title: string; ticked?: string[]; onTick?: (ids: string[]) => void }) {
  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-[1.0625rem] font-bold">{title}</h2>
        {onTick && (
          <p className="text-sm text-pn-neutral-650 tabular-nums" aria-live="polite">
            {ticked.length} of {items.length} ticked
          </p>
        )}
      </div>
      <ul className="space-y-2">
        {items.map((i) => {
          const on = ticked.includes(i.id);
          const [name, size] = i.name.split(" — ");
          const body = (
            <>
              <ItemThumb src={i.image} className="size-16 md:size-[4.5rem]" />
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{name}</span>
                {size && <span className="block text-sm text-pn-neutral-650">{size}</span>}
              </span>
              <span className="text-lg font-extrabold tabular-nums">{i.quantity} ×</span>
            </>
          );
          return (
            <li key={i.id}>
              {onTick ? (
                <label className={cn("flex cursor-pointer items-center gap-4 rounded-2xl p-3 pr-4 transition-colors", on ? "bg-pn-green-100" : "bg-pn-cream hover:bg-pn-sage-100")}>
                  {body}
                  <input type="checkbox" className="peer sr-only" checked={on} onChange={() => onTick(on ? ticked.filter((x) => x !== i.id) : [...ticked, i.id])} />
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-xl border-2 peer-focus-visible:ring-3 peer-focus-visible:ring-primary/40",
                      on ? "border-primary bg-primary text-primary-foreground" : "border-pn-neutral-500 bg-pn-ivory"
                    )}
                  >
                    {on && <Check className="size-5" strokeWidth={3} />}
                  </span>
                </label>
              ) : (
                <div className="flex items-center gap-4 rounded-2xl bg-pn-cream p-3 pr-4">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The bag and its next step. "Packed" waits for every tick, so nothing is left on the table. */
export function PackOrder({
  items,
  actions,
  children,
}: {
  items: BagItem[];
  actions: Omit<ComponentProps<typeof DeliveryActions>, "left">;
  /** Notes and warnings between the bag and the buttons. */
  children?: ReactNode;
}) {
  const [ticked, setTicked] = useState<string[]>([]);
  const packing = actions.status === "PREPARING" && actions.canUpdate && actions.mode !== "PICKUP";
  return (
    <div className="space-y-5">
      <BagList items={items} title={packing ? "Put these in the bag" : "In the bag"} ticked={ticked} onTick={packing ? setTicked : undefined} />
      {children}
      <div className="print:hidden">
        <DeliveryActions {...actions} left={packing ? items.length - ticked.length : 0} />
      </div>
    </div>
  );
}

export function PrintSlip() {
  return (
    <Button variant="outline" className="h-11 rounded-xl px-4 font-bold print:hidden" onClick={() => window.print()}>
      <Printer data-icon="inline-start" />
      Print slip
    </Button>
  );
}
