"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bike,
  CornerDownLeft,
  FileText,
  LifeBuoy,
  Package,
  Search,
  ShoppingBag,
  Store,
  User,
  type LucideIcon,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { searchAdmin, searchOutlet, type SearchHit } from "@/lib/actions/staff-search";
import { cn } from "@/lib/utils";

export type PaletteLink = { title: string; href: string; group?: string };

const KIND: Record<SearchHit["kind"], { label: string; icon: LucideIcon }> = {
  order: { label: "Orders", icon: ShoppingBag },
  customer: { label: "Customers", icon: User },
  product: { label: "Products", icon: Package },
  outlet: { label: "Shops", icon: Store },
  rider: { label: "Delivery people", icon: Bike },
  ticket: { label: "Support", icon: LifeBuoy },
};

type Row = { key: string; title: string; subtitle?: string; href: string; icon: LucideIcon; image?: string | null; group: string };

/**
 * Jump anywhere in a staff portal from the keyboard: Ctrl/⌘+K, type, Enter.
 * Pages match as you type; records (orders, customers, products, shops,
 * riders, tickets) come from the server after a short pause, each kind only
 * when the viewer's role may read it. `outlet` scopes the search to one shop.
 */
export function CommandPalette({ pages, outlet }: { pages: PaletteLink[]; outlet?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Records: debounced, and the latest answer wins. Short queries show
  // pages only (`hits` is ignored below two characters).
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    let stale = false;
    const timer = setTimeout(() => {
      (outlet ? searchOutlet(outlet, q) : searchAdmin(q))
        .then((r) => {
          if (stale) return;
          setHits(r);
          setActive(0);
        })
        .catch(() => !stale && setHits([]))
        .finally(() => !stale && setLoading(false));
    }, 220);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query, outlet]);

  function type(value: string) {
    setQuery(value);
    setActive(0);
    setLoading(value.trim().length >= 2);
  }

  const rows: Row[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pageRows = pages
      .filter((p) => !q || p.title.toLowerCase().includes(q) || p.group?.toLowerCase().includes(q))
      .slice(0, q ? 6 : 8)
      .map((p) => ({ key: `page-${p.href}`, title: p.title, subtitle: p.group, href: p.href, icon: FileText, group: "Go to" }));
    const recordRows = (q.length >= 2 ? hits : []).map((h) => ({
      key: `${h.kind}-${h.id}`,
      title: h.title,
      subtitle: h.subtitle,
      href: h.href,
      icon: KIND[h.kind].icon,
      image: h.image,
      group: KIND[h.kind].label,
    }));
    return [...recordRows, ...pageRows];
  }, [pages, hits, query]);

  useEffect(() => {
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function go(row: Row | undefined) {
    if (!row) return;
    setOpen(false);
    setQuery("");
    router.push(row.href);
  }

  let lastGroup = "";
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden h-11 w-full max-w-[28rem] min-w-0 items-center gap-2.5 rounded-2xl border border-pn-neutral-300 bg-pn-ivory px-4 text-sm text-pn-neutral-650 transition-colors hover:border-pn-sage-400 md:flex"
      >
        <Search className="size-4" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-left">{outlet ? "Order, product or cart code" : "Order, customer, product or shop"}</span>
        <kbd className="rounded-md border border-pn-neutral-300 bg-pn-cream px-1.5 py-0.5 font-sans text-[0.6875rem]">Ctrl K</kbd>
      </button>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search"
        className="grid size-10 shrink-0 place-items-center rounded-xl text-pn-neutral-700 hover:bg-pn-sage-100 md:hidden"
      >
        <Search className="size-[1.125rem]" aria-hidden />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[12vh] max-w-[min(40rem,calc(100vw-1.5rem))] translate-y-0 gap-0 overflow-hidden rounded-2xl p-0" showCloseButton={false}>
          <DialogTitle className="sr-only">Search</DialogTitle>
          <div className="flex items-center gap-3 border-b border-pn-neutral-200 px-4">
            <Search className="size-5 shrink-0 text-pn-neutral-650" aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(e) => type(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((i) => Math.min(rows.length - 1, i + 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((i) => Math.max(0, i - 1));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  go(rows[active]);
                }
              }}
              placeholder={outlet ? "Order number or product…" : "Order number, customer, product, shop, delivery person…"}
              aria-label="Search"
              role="combobox"
              aria-expanded
              aria-controls="pn-palette-list"
              aria-activedescendant={rows[active] ? `pn-palette-${active}` : undefined}
              className="h-14 flex-1 bg-transparent text-[0.95rem] outline-none placeholder:text-pn-neutral-650"
            />
            {loading && <span className="size-4 animate-spin rounded-full border-2 border-pn-sage-300 border-t-primary" aria-hidden />}
          </div>

          <ul id="pn-palette-list" ref={list} role="listbox" className="max-h-[min(26rem,60vh)] overflow-y-auto p-2">
            {rows.length === 0 && (
              <li className="px-3 py-8 text-center text-sm text-pn-neutral-650">
                {query.trim().length < 2 ? "Type to search." : loading ? "Searching…" : `Nothing matches “${query.trim()}”.`}
              </li>
            )}
            {rows.map((row, i) => {
              const header = row.group !== lastGroup ? row.group : null;
              lastGroup = row.group;
              const Icon = row.icon;
              return (
                <li key={row.key} role="presentation">
                  {header && <p className="px-3 pt-3 pb-1.5 text-xs font-semibold text-pn-neutral-650">{header}</p>}
                  <div
                    id={`pn-palette-${i}`}
                    data-index={i}
                    role="option"
                    aria-selected={i === active}
                    onMouseMove={() => setActive(i)}
                    onClick={() => go(row)}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5",
                      i === active ? "bg-pn-sage-100" : "hover:bg-pn-sage-50"
                    )}
                  >
                    {row.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={row.image} alt="" className="size-9 shrink-0 rounded-lg bg-pn-sage-50 object-cover" />
                    ) : (
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-pn-sage-100 text-pn-green-700">
                        <Icon className="size-4" aria-hidden />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{row.title}</span>
                      {row.subtitle && <span className="block truncate text-xs text-pn-neutral-650">{row.subtitle}</span>}
                    </span>
                    {i === active && <CornerDownLeft className="size-4 shrink-0 text-pn-neutral-650" aria-hidden />}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center gap-4 border-t border-pn-neutral-200 bg-pn-cream/60 px-4 py-2 text-[0.6875rem] text-pn-neutral-650">
            <span>↑ ↓ to move</span>
            <span>Enter to open</span>
            <span>Esc to close</span>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
