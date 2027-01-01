"use client";

import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus, Printer } from "lucide-react";
import { Qr } from "@/components/shared/qr";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Item = { url: string; path: string; name: string; size: string; sku: string; price: number; shopOnly: boolean };
const MAX_COPIES = 100;
const noop = () => () => {};

/**
 * How many labels of each, then the browser's own print window. The sheet is
 * drawn outside the page (globals.css hides everything else in print), twelve
 * to an A4.
 */
export function QrLabels({ shop, items }: { shop: string; items: Item[] }) {
  const [copies, setCopies] = useState<Record<string, number>>({});
  const [query, setQuery] = useState("");
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const q = query.trim().toLowerCase();
  const shown = q ? items.filter((i) => `${i.name} ${i.size} ${i.sku}`.toLowerCase().includes(q)) : items;
  const total = Object.values(copies).reduce((n, c) => n + c, 0);
  const set = (url: string, n: number) => setCopies((c) => ({ ...c, [url]: Math.max(0, Math.min(MAX_COPIES, n)) }));

  return (
    <>
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-y border-border bg-pn-ivory px-5 py-4">
        <Input aria-label="Find a product" placeholder="Product, size or SKU…" className="h-11 w-full sm:w-64" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Button variant="outline" className="h-11" onClick={() => setCopies((c) => ({ ...c, ...Object.fromEntries(shown.map((i) => [i.url, c[i.url] || 1])) }))}>
          One of each{q ? " found" : ""}
        </Button>
        {total > 0 && (
          <Button variant="ghost" className="h-11" onClick={() => setCopies({})}>
            Clear
          </Button>
        )}
        <Button className="h-12 rounded-2xl bg-pn-marigold px-5! font-bold text-pn-charcoal hover:bg-pn-gold-500 sm:ml-auto" disabled={total === 0} onClick={() => window.print()}>
          <Printer data-icon="inline-start" aria-hidden />
          {total === 0 ? "Print labels" : `Print ${total} label${total === 1 ? "" : "s"}, ${Math.ceil(total / 12)} page${total > 12 ? "s" : ""}`}
        </Button>
      </div>
      <ul className="divide-y divide-border">
        {shown.map((i) => (
          <li key={i.url} className="flex items-center gap-4 px-5 py-3">
            <Qr value={i.url} label={`QR for ${i.name}, ${i.size}`} className="hidden w-16 shrink-0 sm:block [&_svg]:h-auto [&_svg]:w-full" />
            <div className="min-w-0 flex-1">
              <p className="font-bold">{i.name}</p>
              <p className="text-sm text-pn-neutral-650">
                {i.size} · ₹{i.price.toLocaleString("en-IN", { maximumFractionDigits: 2 })} in your shop{i.shopOnly && " · shop only"}
              </p>
              <a href={`${i.path}?preview`} target="_blank" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
                See what they see
              </a>
            </div>
            <div className="inline-flex shrink-0 items-center rounded-xl bg-pn-cream">
              <button type="button" aria-label={`One label fewer for ${i.name}, ${i.size}`} disabled={!copies[i.url]} className="grid size-11 place-items-center rounded-xl hover:bg-pn-sage-100 disabled:opacity-35" onClick={() => set(i.url, (copies[i.url] ?? 0) - 1)}>
                <Minus className="size-4" aria-hidden />
              </button>
              <input
                aria-label={`Labels for ${i.name}, ${i.size}`}
                inputMode="numeric"
                placeholder="0"
                value={copies[i.url] || ""}
                onChange={(e) => set(i.url, Number(e.target.value.replace(/\D/g, "")))}
                className="h-11 w-10 bg-transparent text-center font-bold tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
              <button type="button" aria-label={`One label more for ${i.name}, ${i.size}`} className="grid size-11 place-items-center rounded-xl hover:bg-pn-sage-100" onClick={() => set(i.url, (copies[i.url] ?? 0) + 1)}>
                <Plus className="size-4" aria-hidden />
              </button>
            </div>
          </li>
        ))}
        {shown.length === 0 && <li className="px-5 py-10 text-center text-sm text-pn-neutral-650">Nothing matches that.</li>}
      </ul>

      {mounted &&
        createPortal(
          <div className="pn-print" aria-hidden>
            {items.flatMap((i) =>
              Array.from({ length: copies[i.url] ?? 0 }, (_, n) => (
                <div key={`${i.url}-${n}`} className="pn-print-label">
                  {/* eslint-disable-next-line @next/next/no-img-element -- printed, not served at a size */}
                  <img src="/assets/logo-small.png" alt="" className="pn-print-logo" />
                  <Qr value={i.url} label="" />
                  <p className="pn-print-name">{i.name}</p>
                  <p>{i.size}</p>
                  <p className="pn-print-small">
                    Scan for the price · {shop}
                    <br />
                    {i.sku}
                  </p>
                </div>
              ))
            )}
          </div>,
          document.body
        )}
    </>
  );
}
