import Link from "next/link";
import { X } from "lucide-react";
import {
  DIFFICULTIES,
  ENVIRONMENTS,
  LIGHT_NEEDS,
  WATER_NEEDS,
} from "@/lib/plant-attributes";
import { cn } from "@/lib/utils";

type SearchParams = Record<string, string | string[] | undefined>;

/**
 * Builds a shop URL with one parameter changed, everything else preserved.
 *
 * Selecting a filter always resets to page 1: staying on page 3 of a
 * narrower result set is how a customer ends up looking at an empty grid and
 * concluding the shop is out of stock.
 */
function withParam(
  searchParams: SearchParams,
  key: string,
  value: string | null
): string {
  const params = new URLSearchParams();

  for (const [k, v] of Object.entries(searchParams)) {
    if (k === key || k === "page") continue;
    if (typeof v === "string" && v) params.set(k, v);
  }

  if (value) params.set(key, value);

  const query = params.toString();
  return query ? `/shop?${query}` : "/shop";
}

function isActive(searchParams: SearchParams, key: string, value: string) {
  return searchParams[key] === value;
}

/** Rupees, at the visitor's city price. */
const PRICE_BANDS = [
  { value: "0-299", label: "Under ₹300" },
  { value: "300-599", label: "₹300 to ₹599" },
  { value: "600-999", label: "₹600 to ₹999" },
  { value: "1000-", label: "₹1,000 and up" },
] as const;

/** One filter group. Radio semantics: these narrow, they do not combine. */
function Group({
  title,
  paramKey,
  options,
  searchParams,
}: {
  title: string;
  paramKey: string;
  options: readonly { value: string; label: string }[];
  searchParams: SearchParams;
}) {
  const selected = searchParams[paramKey];

  return (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="mt-2.5 space-y-0.5">
        {options.map((option) => {
          const active = isActive(searchParams, paramKey, option.value);
          return (
            <li key={option.value}>
              <Link
                href={withParam(
                  searchParams,
                  paramKey,
                  // Clicking the selected option clears it — without this a
                  // filter can only be removed from the summary row above.
                  active ? null : option.value
                )}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "flex min-h-9 items-center gap-2.5 rounded-lg px-2 text-sm transition-colors",
                  active
                    ? "font-medium text-primary"
                    : "text-pn-neutral-700 hover:bg-pn-sage-100"
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded-full border",
                    active
                      ? "border-primary bg-primary"
                      : "border-pn-neutral-400"
                  )}
                >
                  {active && (
                    <span className="size-1.5 rounded-full bg-pn-neutral-0" />
                  )}
                </span>
                {option.label}
              </Link>
            </li>
          );
        })}
      </ul>
      {selected && (
        <Link
          href={withParam(searchParams, paramKey, null)}
          className="mt-1.5 inline-flex px-2 text-xs text-muted-foreground underline-offset-4 hover:underline"
        >
          Clear
        </Link>
      )}
    </div>
  );
}

/**
 * The shop's filter rail.
 *
 * Every group maps to a real column on Product, so a filter that returns
 * nothing means the nursery genuinely has none of that — not that the filter
 * is decorative. Products with the attribute unset never appear under any of
 * its values, which is correct: an unfilled row is "not stated", not "no".
 *
 * It is server-rendered links rather than a client form so the filtered state
 * is a shareable URL and works without JavaScript.
 */
export function ShopFilters({
  searchParams,
  categories,
  collections,
  sellers = [],
}: {
  searchParams: SearchParams;
  categories: { id: string; name: string; slug: string }[];
  collections: { id: string; name: string; slug: string }[];
  /** Partner nurseries delivering to the visitor's pincode. */
  sellers?: { slug: string; name: string }[];
}) {
  const petSafeOn = searchParams.petSafe === "true";

  return (
    <aside className="space-y-7" aria-label="Filters">
      {categories.length > 0 && (
        <Group
          title="Category"
          paramKey="category"
          options={categories.map((c) => ({ value: c.slug, label: c.name }))}
          searchParams={searchParams}
        />
      )}

      {collections.length > 0 && (
        <Group
          title="Collection"
          paramKey="collection"
          options={collections.map((c) => ({ value: c.slug, label: c.name }))}
          searchParams={searchParams}
        />
      )}

      {sellers.length > 0 && (
        <Group
          title="Sold by"
          paramKey="seller"
          options={sellers.map((s) => ({ value: s.slug, label: s.name }))}
          searchParams={searchParams}
        />
      )}

      <Group title="Price" paramKey="price" options={PRICE_BANDS} searchParams={searchParams} />

      <Group
        title="Difficulty"
        paramKey="difficulty"
        options={DIFFICULTIES}
        searchParams={searchParams}
      />

      <Group
        title="Light"
        paramKey="lightNeed"
        options={LIGHT_NEEDS}
        searchParams={searchParams}
      />

      <Group
        title="Watering"
        paramKey="waterNeed"
        options={WATER_NEEDS}
        searchParams={searchParams}
      />

      <Group
        title="Environment"
        paramKey="environment"
        options={ENVIRONMENTS}
        searchParams={searchParams}
      />

      <div>
        <h3 className="text-sm font-semibold">Households</h3>
        {/* A toggle, not a group: "show me toxic plants" is not a question
            anyone asks, so the off state is simply "no preference". */}
        <Link
          href={withParam(searchParams, "petSafe", petSafeOn ? null : "true")}
          aria-pressed={petSafeOn}
          className={cn(
            "mt-2.5 inline-flex min-h-9 items-center gap-2 rounded-full border px-3.5 text-sm transition-colors",
            petSafeOn
              ? "border-primary bg-pn-green-50 font-medium text-primary"
              : "border-border bg-pn-ivory hover:border-pn-sage-400"
          )}
        >
          Safe for pets
          {petSafeOn && <X className="size-3.5" aria-hidden />}
        </Link>
      </div>
    </aside>
  );
}
