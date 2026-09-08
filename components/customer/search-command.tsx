"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { ArrowRight, Flame, Search, TrendingUp } from "lucide-react";
import { Input } from "@/components/ui/input";
import { LeafMark } from "@/components/shared/leaf-mark";
import { cn } from "@/lib/utils";

interface SearchResult {
  id: string;
  name: string;
  slug: string;
  price: number | null;
  image: string | null;
  shortDescription?: string | null;
}

interface Discover {
  categories: { id: string; name: string; slug: string }[];
  products: SearchResult[];
}

const formatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/**
 * Header and mobile search.
 *
 * Two states in one panel. With nothing typed it is a way in — the categories
 * that actually hold products, and the products the admin flagged as
 * featured. Once there are two characters it becomes a listbox of matches
 * with thumbnails, which the API had always returned and this component threw
 * away.
 *
 * The discovery payload is fetched once per mount, on first focus rather than
 * on render: most page views never touch the search box, and that request
 * would otherwise be on the critical path of every page in the site.
 */
export function SearchCommand({
  className,
  placeholder = "Search plants, pots, care…",
}: {
  className?: string;
  placeholder?: string;
} = {}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [discover, setDiscover] = useState<Discover | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(null);
  const discoverRequested = useRef(false);

  const typing = query.trim().length > 1;
  const showResults = typing && results.length > 0;
  const showDiscover =
    !typing && Boolean(discover?.categories.length || discover?.products.length);

  const fetchResults = useCallback(async (q: string) => {
    if (q.length < 2) {
      setResults([]);
      return;
    }
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      const data: SearchResult[] = await res.json();
      setResults(data);
      setIsOpen(true);
      setActiveIndex(-1);
    } catch {
      setResults([]);
    }
  }, []);

  const loadDiscover = useCallback(async () => {
    if (discoverRequested.current) return;
    discoverRequested.current = true;
    try {
      const res = await fetch("/api/search?discover=1");
      setDiscover(await res.json());
    } catch {
      // A failed discovery fetch leaves the panel closed until they type,
      // which is the same as this component behaved before.
    }
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchResults(query), 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query, fetchResults]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function close() {
    setIsOpen(false);
    setActiveIndex(-1);
  }

  function navigate(slug: string) {
    close();
    setQuery("");
    router.push(`/shop/${slug}`);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (activeIndex >= 0 && results[activeIndex]) {
      navigate(results[activeIndex].slug);
    } else if (query.trim()) {
      close();
      router.push(`/search?q=${encodeURIComponent(query.trim())}`);
      setQuery("");
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      close();
      return;
    }
    if (!isOpen || !showResults) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev < results.length - 1 ? prev + 1 : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev > 0 ? prev - 1 : results.length - 1));
    }
  }

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <form onSubmit={handleSubmit} role="search">
        <div className="relative">
          <Search
            className="absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsOpen(true);
            }}
            onFocus={() => {
              setIsOpen(true);
              void loadDiscover();
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            aria-label={placeholder}
            role="combobox"
            aria-expanded={isOpen && (showResults || showDiscover)}
            aria-controls="pn-search-panel"
            aria-autocomplete="list"
            aria-activedescendant={
              activeIndex >= 0 && results[activeIndex]
                ? `pn-search-option-${results[activeIndex].id}`
                : undefined
            }
            className="h-11 rounded-full bg-pn-ivory pl-10 md:pl-10"
          />
        </div>
      </form>

      {/* Always rendered so the live region can announce a result count to a
          screen reader; only the list itself is conditional. */}
      <p className="sr-only" role="status">
        {typing
          ? `${results.length} ${results.length === 1 ? "result" : "results"}`
          : ""}
      </p>

      {isOpen && (showResults || showDiscover) && (
        <div
          id="pn-search-panel"
          className="absolute top-full left-0 z-50 mt-2 w-full overflow-hidden rounded-card border border-border bg-popover shadow-pn-md"
        >
          {showResults ? (
            <ul role="listbox" aria-label="Product suggestions">
              {results.map((item, i) => (
                <li key={item.id} role="none">
                  <button
                    id={`pn-search-option-${item.id}`}
                    role="option"
                    aria-selected={i === activeIndex}
                    type="button"
                    className={cn(
                      "flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-pn-sage-100",
                      i === activeIndex && "bg-pn-sage-100"
                    )}
                    onClick={() => navigate(item.slug)}
                    onMouseEnter={() => setActiveIndex(i)}
                  >
                    {/* The API has always returned an image and this list
                        never used it — a name alone is slower to recognise
                        than a photograph of the plant. */}
                    <span className="relative size-11 shrink-0 overflow-hidden rounded-lg bg-pn-sage-100">
                      {item.image ? (
                        <Image
                          src={item.image}
                          alt=""
                          fill
                          className="object-cover"
                          sizes="44px"
                        />
                      ) : (
                        <span className="flex h-full items-center justify-center text-pn-sage-400">
                          <LeafMark className="size-4" />
                        </span>
                      )}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {item.name}
                      </span>
                      {item.shortDescription && (
                        <span className="block truncate text-xs text-muted-foreground">
                          {item.shortDescription}
                        </span>
                      )}
                    </span>

                    {item.price !== null && (
                      <span className="shrink-0 text-sm font-medium tabular-nums">
                        {formatter.format(item.price)}
                      </span>
                    )}
                  </button>
                </li>
              ))}

              <li role="none" className="border-t border-border">
                <button
                  type="button"
                  onClick={handleSubmit}
                  className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium text-primary transition-colors hover:bg-pn-sage-100"
                >
                  See all results for &ldquo;{query.trim()}&rdquo;
                  <ArrowRight className="size-4" aria-hidden />
                </button>
              </li>
            </ul>
          ) : (
            <div className="p-4">
              {discover!.categories.length > 0 && (
                <div>
                  <p className="pn-eyebrow flex items-center gap-1.5 text-pn-green-700">
                    <TrendingUp className="size-3.5" aria-hidden />
                    Popular choices
                  </p>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {discover!.categories.map((category) => (
                      <li key={category.id}>
                        <button
                          type="button"
                          onClick={() => {
                            close();
                            router.push(`/shop?category=${category.slug}`);
                          }}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-pn-green-600 px-3.5 text-sm font-medium text-pn-neutral-0 transition-colors hover:bg-pn-green-700"
                        >
                          {category.name}
                          <ArrowRight className="size-3.5" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {discover!.products.length > 0 && (
                <div className="mt-5">
                  <p className="pn-eyebrow flex items-center gap-1.5 text-pn-green-700">
                    <Flame className="size-3.5" aria-hidden />
                    Our picks
                  </p>
                  <ul className="mt-3 grid grid-cols-3 gap-3">
                    {discover!.products.map((product) => (
                      <li key={product.id}>
                        <button
                          type="button"
                          onClick={() => navigate(product.slug)}
                          className="group block w-full overflow-hidden rounded-inset text-left ring-1 ring-foreground/8 transition-shadow hover:shadow-pn-sm"
                        >
                          <span className="relative block aspect-square bg-pn-sage-100">
                            {product.image ? (
                              <Image
                                src={product.image}
                                alt=""
                                fill
                                className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                                sizes="140px"
                              />
                            ) : (
                              <span className="flex h-full items-center justify-center text-pn-sage-400">
                                <LeafMark className="size-6" />
                              </span>
                            )}
                          </span>
                          <span className="block p-2.5">
                            <span className="block truncate text-sm font-medium">
                              {product.name}
                            </span>
                            {product.price !== null && (
                              <span className="mt-0.5 block text-sm tabular-nums">
                                {formatter.format(product.price)}
                              </span>
                            )}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
