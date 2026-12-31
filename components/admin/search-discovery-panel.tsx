"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Panel } from "@/components/admin/page-header";
import { ScaledPreview } from "@/components/admin/scaled-preview";
import { saveSearchDiscovery } from "@/lib/actions/search-discovery";
import { SearchDiscoveryView } from "@/components/customer/search-discovery-view";
import { Search } from "lucide-react";
import { errorText } from "@/lib/user-error";

type Category = {
  id: string;
  name: string;
  slug: string;
  _count: { products: number };
};
type Product = {
  id: string;
  name: string;
  slug: string;
  isFeatured: boolean;
  price: number | null;
  image: string | null;
};

/** The panel shows at most this many picks (getSearchDiscovery). */
const SHOWN_PICKS = 6;

/**
 * Curate the search panel's "Popular choices" (categories) and "Our picks"
 * (products). Leaving a list empty hands that section back to the automatic
 * pick — it is never blank.
 */
export function SearchDiscoveryPanel({
  selected,
  isActive: initialActive,
  allCategories,
  allProducts,
}: {
  selected: { categorySlugs: string[]; productSlugs: string[] };
  isActive: boolean;
  allCategories: Category[];
  allProducts: Product[];
}) {
  const [categorySlugs, setCategorySlugs] = useState<string[]>(
    selected.categorySlugs
  );
  const [productSlugs, setProductSlugs] = useState<string[]>(
    selected.productSlugs
  );
  const [isActive, setIsActive] = useState(initialActive);
  const [filter, setFilter] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const toggle = (
    list: string[],
    set: (v: string[]) => void,
    slug: string,
    cap: number
  ) => {
    if (list.includes(slug)) set(list.filter((s) => s !== slug));
    else if (list.length < cap) set([...list, slug]);
    else toast.error(`Up to ${cap} only`);
  };

  // What shoppers will see, worked out the way getSearchDiscovery does: the
  // curated lists when on and non-empty, else the automatic pick.
  const bySlug = <T extends { slug: string }>(rows: T[], slugs: string[]) =>
    slugs.map((s) => rows.find((r) => r.slug === s)).filter((r): r is T => Boolean(r));
  const pickedCategories = isActive ? bySlug(allCategories, categorySlugs) : [];
  const pickedProducts = isActive ? bySlug(allProducts, productSlugs) : [];
  const autoCategories = pickedCategories.length === 0;
  const autoProducts = pickedProducts.length === 0;
  const preview = {
    categories: autoCategories ? allCategories.filter((c) => c._count.products > 0).slice(0, 4) : pickedCategories,
    products: (autoProducts ? allProducts.filter((p) => p.isFeatured).slice(0, 3) : pickedProducts).slice(0, SHOWN_PICKS),
  };

  // Picked products pinned on top, in pick order, then the rest A–Z.
  const q = filter.trim().toLowerCase();
  const matches = (p: Product) => p.name.toLowerCase().includes(q);
  const picked = bySlug(allProducts, productSlugs).filter(matches);
  const filtered = [...picked, ...allProducts.filter((p) => !productSlugs.includes(p.slug) && matches(p))];
  const pickedCount = picked.length;

  function save() {
    startTransition(async () => {
      try {
        await saveSearchDiscovery({ categorySlugs, productSlugs, isActive });
        toast.success("Search discovery saved");
        router.refresh();
      } catch (error) {
        toast.error(errorText(error, "Could not save"));
      }
    });
  }

  return (
    <Panel
      title="Search discovery"
      description={
        "The “Popular choices” and “Our picks” shown in the search panel before a shopper types. Empty = automatic pick."
      }
    >
      <label className="flex items-center gap-2.5 text-sm">
        <Checkbox
          checked={isActive}
          onCheckedChange={(v: boolean) => setIsActive(v)}
        />
        Use this curated set (off = always automatic)
      </label>

      <div className="mt-5 grid gap-6 lg:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_22rem]">
        <section className="flex min-w-0 flex-col gap-2">
          <ColumnHeading label="Popular choices · categories" count={`${categorySlugs.length}/8`} />
          <div className="overflow-hidden rounded-lg border border-pn-neutral-200">
            <p className="flex h-11 items-center border-b border-pn-neutral-200 bg-pn-ivory px-3 text-xs text-pn-neutral-650">
              Shown as chips, in the order picked
            </p>
            <List>
              {allCategories.map((c) => (
                <Row
                  key={c.id}
                  checked={categorySlugs.includes(c.slug)}
                  onToggle={() => toggle(categorySlugs, setCategorySlugs, c.slug, 8)}
                  label={c.name}
                  aside={<span className="tabular-nums">{c._count.products}</span>}
                />
              ))}
            </List>
          </div>
        </section>

        <section className="flex min-w-0 flex-col gap-2">
          <ColumnHeading
            label="Our picks · products"
            count={`${productSlugs.length}/12`}
            note={productSlugs.length > SHOWN_PICKS ? `only the first ${SHOWN_PICKS} show` : undefined}
          />
          <div className="overflow-hidden rounded-lg border border-pn-neutral-200">
            <div className="flex h-11 items-center border-b border-pn-neutral-200 bg-pn-ivory px-2">
              <Input
                aria-label="Filter products"
                placeholder="Filter products…"
                className="h-8 bg-background"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            </div>
            <List>
              {filtered.map((p, i) => (
                <Row
                  key={p.id}
                  checked={productSlugs.includes(p.slug)}
                  onToggle={() => toggle(productSlugs, setProductSlugs, p.slug, 12)}
                  label={p.name}
                  aside={p.isFeatured ? "featured" : undefined}
                  divider={i === pickedCount - 1 && i < filtered.length - 1}
                />
              ))}
              {filtered.length === 0 && <p className="flex h-8 items-center text-xs text-muted-foreground">No products match.</p>}
            </List>
          </div>
        </section>

        {/* What a shopper sees on tapping the search box. */}
        <section className="flex min-w-0 flex-col gap-2 lg:col-span-2 xl:col-span-1">
          <ColumnHeading label="Preview" />
          <div className="w-full max-w-md space-y-2 xl:max-w-none">
            {/* Drawn at the real dropdown's width and scaled to the column, so it keeps its shape. */}
            <ScaledPreview width={480} className="rounded-xl">
              <div className="flex items-center gap-2 border-b border-border px-4 py-3 text-sm text-muted-foreground">
                <Search className="size-4" aria-hidden />
                Search plants, pots, care…
              </div>
              <SearchDiscoveryView discover={preview} onCategory={() => {}} onProduct={() => {}} />
            </ScaledPreview>
            {(autoCategories || autoProducts) && (
              <p className="text-xs text-muted-foreground">
                {autoCategories && autoProducts
                  ? "Both lists are automatic"
                  : autoCategories
                    ? "Popular choices are automatic"
                    : "Our picks are automatic"}
                : {autoCategories ? "the first 4 categories with products" : ""}
                {autoCategories && autoProducts ? " and " : ""}
                {autoProducts ? "3 featured products" : ""}.
              </p>
            )}
          </div>
        </section>
      </div>

      <div className="mt-5 flex justify-end">
        <Button onClick={save} disabled={pending} aria-busy={pending}>
          <ButtonSpinner pending={pending} />
          {pending ? "Saving…" : "Save discovery"}
        </Button>
      </div>
    </Panel>
  );
}

function ColumnHeading({ label, count, note }: { label: string; count?: string; note?: string }) {
  return (
    <div className="flex h-5 items-baseline justify-between gap-3 text-xs">
      <p className="font-medium text-pn-neutral-700">{label}</p>
      {count && (
        <p className="text-pn-neutral-650 tabular-nums">
          {note && <span className="mr-1.5 text-pn-warning-ink">{note}</span>}
          {count}
        </p>
      )}
    </div>
  );
}

/**
 * Exactly 12 rows tall (rows are a fixed 2rem) and snapping to rows, so the
 * box never rests on half an item.
 */
function List({ children }: { children: React.ReactNode }) {
  return <div className="h-[24rem] snap-y snap-mandatory overflow-y-auto px-1">{children}</div>;
}

function Row({
  checked,
  onToggle,
  label,
  aside,
  divider,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
  aside?: React.ReactNode;
  divider?: boolean;
}) {
  return (
    <label
      className={`flex h-8 cursor-pointer snap-start items-center gap-2.5 rounded-md px-2 text-sm hover:bg-pn-sage-50 ${
        divider ? "rounded-b-none border-b border-pn-neutral-200" : ""
      }`}
    >
      <Checkbox checked={checked} onCheckedChange={onToggle} />
      <span className="min-w-0 flex-1 truncate" title={label}>
        {label}
      </span>
      {aside && <span className="shrink-0 text-xs text-muted-foreground">{aside}</span>}
    </label>
  );
}
