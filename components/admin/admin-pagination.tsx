import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Shared pagination for every list on the platform (admin, outlet, rider,
 * customer). Server-rendered links: the page number lives in the URL and the
 * server loads only that page (see `pageSlice` in lib/validation.ts).
 *
 * `param` names the search param, so one page can paginate two lists
 * independently (e.g. `ledgerPage` and `paidPage`).
 */
export function AdminPagination({
  page,
  totalPages,
  total,
  pathname,
  searchParams,
  param = "page",
  noun = ["record", "records"],
}: {
  page: number;
  totalPages: number;
  total: number;
  pathname: string;
  searchParams: Record<string, string | string[] | undefined>;
  param?: string;
  noun?: [string, string];
}) {
  const count = `${total.toLocaleString("en-IN")} ${total === 1 ? noun[0] : noun[1]}`;
  if (totalPages <= 1) {
    return <p className="border-t border-pn-neutral-200 px-5 py-3.5 text-[0.8125rem] text-pn-neutral-650">{count}</p>;
  }

  const href = (target: number) => ({ pathname, query: { ...searchParams, [param]: target } });
  const step =
    "inline-flex h-9 items-center gap-1.5 rounded-xl border border-pn-neutral-300 bg-pn-ivory px-3 text-sm font-medium transition-colors";

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-pn-neutral-200 px-5 py-3.5"
    >
      {page > 1 ? (
        <Link href={href(page - 1)} className={cn(step, "hover:border-pn-sage-400 hover:bg-pn-sage-50")} rel="prev">
          <ChevronLeft className="size-4" aria-hidden />
          Previous
        </Link>
      ) : (
        <span aria-disabled className={cn(step, "cursor-not-allowed text-pn-neutral-500")}>
          <ChevronLeft className="size-4" aria-hidden />
          Previous
        </span>
      )}

      <div className="flex flex-col items-center gap-1 sm:flex-row sm:gap-3">
        <ol className="hidden items-center gap-1 sm:flex">
          {pageWindow(page, totalPages).map((n, i) =>
            n === null ? (
              <li key={`gap-${i}`} aria-hidden className="px-1 text-sm text-pn-neutral-500">
                …
              </li>
            ) : (
              <li key={n}>
                <Link
                  href={href(n)}
                  aria-label={`Page ${n}`}
                  aria-current={n === page ? "page" : undefined}
                  className={cn(
                    "grid size-9 place-items-center rounded-xl text-sm tabular-nums transition-colors",
                    n === page
                      ? "bg-primary font-semibold text-primary-foreground"
                      : "text-pn-neutral-700 hover:bg-pn-sage-100 hover:text-foreground"
                  )}
                >
                  {n}
                </Link>
              </li>
            )
          )}
        </ol>
        <p className="text-[0.8125rem] text-pn-neutral-650 tabular-nums">
          <span className="sm:hidden">Page {page} of {totalPages} · </span>
          {count}
        </p>
      </div>

      {page < totalPages ? (
        <Link href={href(page + 1)} className={cn(step, "hover:border-pn-sage-400 hover:bg-pn-sage-50")} rel="next">
          Next
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      ) : (
        <span aria-disabled className={cn(step, "cursor-not-allowed text-pn-neutral-500")}>
          Next
          <ChevronRight className="size-4" aria-hidden />
        </span>
      )}
    </nav>
  );
}

/** 1 … 4 5 6 … 20: first, last, and two either side of the current page. */
export function pageWindow(page: number, total: number): Array<number | null> {
  const keep = new Set([1, total, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((n) => keep.add(n));
  if (page >= total - 2) [total - 3, total - 2, total - 1].forEach((n) => keep.add(n));
  const pages = [...keep].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const out: Array<number | null> = [];
  pages.forEach((n, i) => {
    if (i > 0 && n - pages[i - 1] > 1) out.push(n - pages[i - 1] === 2 ? n - 1 : null);
    out.push(n);
  });
  return out;
}

/** A filter chip, or a tab between two lists. */
export const filterPill = (on: boolean) =>
  on
    ? "inline-flex h-10 shrink-0 items-center rounded-full border border-primary bg-primary px-4 text-sm font-bold text-primary-foreground"
    : "inline-flex h-10 shrink-0 items-center rounded-full border border-pn-neutral-300 bg-pn-ivory px-4 text-sm font-semibold text-foreground transition-colors hover:border-pn-sage-400";

/**
 * Filter chips backed by a search param. Selection is carried by weight as
 * well as fill, and by `aria-current`.
 */
export function FilterTabs({
  param,
  options,
  active,
  pathname,
  searchParams,
  label,
  allLabel = "All",
}: {
  param: string;
  /** `count`, when given, shows beside the label (how many are in it). */
  options: { value: string; label: string; count?: number }[];
  active?: string;
  pathname: string;
  searchParams: Record<string, string | string[] | undefined>;
  label: string;
  /** The chip with no param set: "All" unless the default means something narrower. */
  allLabel?: string;
}) {
  const base = { ...searchParams };
  delete base.page;

  return (
    <nav aria-label={label} className="flex min-w-0 gap-2 max-sm:-mx-4 max-sm:overflow-x-auto max-sm:px-4 max-sm:[scrollbar-width:none] sm:flex-wrap [&>a]:shrink-0">
      {[{ value: "", label: allLabel }, ...options].map((option) => {
        const isActive = (active ?? "") === option.value;
        const query = { ...base };
        if (option.value) query[param] = option.value;
        else delete query[param];

        return (
          <Link
            key={option.value || "(default)"}
            href={{ pathname, query }}
            aria-current={isActive ? "true" : undefined}
            className={filterPill(isActive)}
          >
            {option.label}
            {"count" in option && option.count !== undefined && (
              <span className="ml-1.5 tabular-nums opacity-70">{option.count}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
