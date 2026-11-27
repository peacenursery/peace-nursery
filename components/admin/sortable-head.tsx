import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";

type Search = Record<string, string | string[] | undefined>;
export type SortDir = "asc" | "desc";

/**
 * Read `?sort=key&dir=asc|desc` against the keys a page allows. Anything else
 * falls back to the page's default, so a hand-edited URL can't order by an
 * arbitrary column.
 */
export function readSort<K extends string>(search: Search, keys: readonly K[], fallback: [K, SortDir]): { key: K; dir: SortDir } {
  const key = keys.includes(search.sort as K) ? (search.sort as K) : fallback[0];
  const dir = search.dir === "asc" || search.dir === "desc" ? search.dir : key === fallback[0] ? fallback[1] : "desc";
  return { key, dir };
}

/**
 * A table header that sorts by its column: a link (works without JS, the URL
 * is shareable), first click descending — biggest, newest, most urgent first —
 * the second flips it. Resets to page 1.
 */
export function SortableHead({
  label,
  sortKey,
  current,
  pathname,
  searchParams,
  align = "left",
  className,
}: {
  label: string;
  sortKey: string;
  current: { key: string; dir: SortDir };
  pathname: string;
  searchParams: Search;
  align?: "left" | "right";
  className?: string;
}) {
  const active = current.key === sortKey;
  const nextDir: SortDir = active && current.dir === "desc" ? "asc" : "desc";
  const query: Search = { ...searchParams, sort: sortKey, dir: nextDir };
  delete query.page;
  const Icon = !active ? ArrowUpDown : current.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <TableHead
      aria-sort={active ? (current.dir === "asc" ? "ascending" : "descending") : undefined}
      className={cn(align === "right" && "text-right", className)}
    >
      <Link
        href={{ pathname, query }}
        className={cn(
          "-mx-1 inline-flex items-center gap-1 rounded-md px-1 py-0.5 transition-colors hover:bg-pn-sage-100 hover:text-foreground",
          align === "right" && "flex-row-reverse",
          active ? "font-semibold text-foreground" : "text-pn-neutral-700"
        )}
      >
        {label}
        <Icon className={cn("size-3.5 shrink-0", !active && "opacity-40")} aria-hidden />
      </Link>
    </TableHead>
  );
}
