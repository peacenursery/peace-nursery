import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Shared pagination for the admin lists.
 *
 * Several of them fetched a paginated result and then rendered only page one
 * with no way to reach page two — `totalPages` was computed and thrown away.
 */
export function AdminPagination({
  page,
  totalPages,
  total,
  pathname,
  searchParams,
}: {
  page: number;
  totalPages: number;
  total: number;
  pathname: string;
  searchParams: Record<string, string | string[] | undefined>;
}) {
  if (totalPages <= 1) {
    return (
      <p className="px-5 py-3 text-xs text-muted-foreground">
        {total} {total === 1 ? "record" : "records"}
      </p>
    );
  }

  const query = (target: number) => ({
    pathname,
    query: { ...searchParams, page: target },
  });

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3"
    >
      <p className="text-xs text-muted-foreground">
        Page {page} of {totalPages} · {total}{" "}
        {total === 1 ? "record" : "records"}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" asChild disabled={page <= 1}>
          <Link href={query(page - 1)} aria-label="Previous page">
            <ChevronLeft data-icon="inline-start" />
            Previous
          </Link>
        </Button>
        <Button
          variant="outline"
          size="sm"
          asChild
          disabled={page >= totalPages}
        >
          <Link href={query(page + 1)} aria-label="Next page">
            Next
            <ChevronRight data-icon="inline-end" />
          </Link>
        </Button>
      </div>
    </nav>
  );
}

/**
 * Filter chips backed by a search param. Selection is carried by border and
 * weight as well as fill, and by `aria-current`.
 */
export function FilterTabs({
  param,
  options,
  active,
  pathname,
  searchParams,
  label,
}: {
  param: string;
  /** `count`, when given, shows beside the label (how many are in it). */
  options: { value: string; label: string; count?: number }[];
  active?: string;
  pathname: string;
  searchParams: Record<string, string | string[] | undefined>;
  label: string;
}) {
  const base = { ...searchParams };
  delete base.page;

  return (
    <nav aria-label={label} className="flex flex-wrap gap-1.5">
      {[{ value: "", label: "All" }, ...options].map((option) => {
        const isActive = (active ?? "") === option.value;
        const query = { ...base };
        if (option.value) query[param] = option.value;
        else delete query[param];

        return (
          <Link
            key={option.value || "all"}
            href={{ pathname, query }}
            aria-current={isActive ? "true" : undefined}
            className={
              isActive
                ? "inline-flex h-8 items-center rounded-full border border-primary bg-pn-green-50 px-3 text-xs font-semibold text-primary"
                : "inline-flex h-8 items-center rounded-full border border-border bg-pn-ivory px-3 text-xs text-foreground transition-colors hover:border-pn-sage-400"
            }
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
