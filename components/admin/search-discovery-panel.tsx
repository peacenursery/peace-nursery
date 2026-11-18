"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Panel } from "@/components/admin/page-header";
import { saveSearchDiscovery } from "@/lib/actions/search-discovery";
import { SearchDiscoveryView } from "@/components/customer/search-discovery-view";
import { Search } from "lucide-react";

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

  const filtered = allProducts.filter((p) =>
    p.name.toLowerCase().includes(filter.trim().toLowerCase())
  );

  function save() {
    startTransition(async () => {
      try {
        await saveSearchDiscovery({ categorySlugs, productSlugs, isActive });
        toast.success("Search discovery saved");
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not save");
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

      <div className="mt-5 grid gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">
            Popular choices — categories ({categorySlugs.length}/8)
          </p>
          <div className="max-h-[28rem] space-y-1.5 overflow-y-auto rounded-lg border p-3">
            {allCategories.map((c) => (
              <label
                key={c.id}
                className="flex items-center gap-2.5 text-sm"
              >
                <Checkbox
                  checked={categorySlugs.includes(c.slug)}
                  onCheckedChange={() =>
                    toggle(categorySlugs, setCategorySlugs, c.slug, 8)
                  }
                />
                <span className="flex-1">{c.name}</span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {c._count.products}
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">
            Our picks — products ({productSlugs.length}/12
            {productSlugs.length > SHOWN_PICKS ? `, only the first ${SHOWN_PICKS} show` : ""})
          </p>
          <Input
            placeholder="Filter products…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <div className="max-h-[25.5rem] space-y-1.5 overflow-y-auto rounded-lg border p-3">
            {filtered.map((p) => (
              <label
                key={p.id}
                className="flex items-center gap-2.5 text-sm"
              >
                <Checkbox
                  checked={productSlugs.includes(p.slug)}
                  onCheckedChange={() =>
                    toggle(productSlugs, setProductSlugs, p.slug, 12)
                  }
                />
                <span className="flex-1">{p.name}</span>
                {p.isFeatured && (
                  <span className="text-xs text-muted-foreground">featured</span>
                )}
              </label>
            ))}
            {filtered.length === 0 && (
              <p className="text-xs text-muted-foreground">No products match.</p>
            )}
          </div>
        </div>
      </div>

        {/* What a shopper sees on tapping the search box. */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Preview</p>
          <div inert className="pn-storefront overflow-hidden rounded-xl bg-background ring-1 ring-border">
            <div className="flex items-center gap-2 border-b border-border px-4 py-3 text-sm text-muted-foreground">
              <Search className="size-4" aria-hidden />
              Search plants, pots, care…
            </div>
            <SearchDiscoveryView discover={preview} onCategory={() => {}} onProduct={() => {}} />
          </div>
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
