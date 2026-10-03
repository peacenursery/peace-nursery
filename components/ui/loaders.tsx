import type { ReactNode } from "react"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"

/**
 * Loader catalogue — pick by surface, do not invent ad-hoc Loader2 classes.
 *
 * | Helper            | Where to use                                              |
 * |-------------------|-----------------------------------------------------------|
 * | ButtonSpinner     | Icon slot inside a Button while an action is pending      |
 * | InlineLoader      | Next to a label / in a toolbar / card header              |
 * | SectionLoader     | Replacing a panel/table body while that block refetches   |
 * | FullPageLoader    | Rare: blocking modal/checkout step covering the viewport  |
 * | Admin*Skeleton    | Route `loading.tsx` — shape of the destination page       |
 *
 * Route navigation → skeletons (`admin-skeletons.tsx`).
 * Mutations on a button → ButtonSpinner.
 * Partial UI refresh → SectionLoader / InlineLoader.
 */

/**
 * Leading slot inside a Button while an action is pending.
 * Pass an icon as children to swap; omit children for spinner-only.
 */
export function ButtonSpinner({
  pending,
  children = null,
  className,
}: {
  pending: boolean
  children?: ReactNode
  className?: string
}) {
  if (pending) {
    return <Spinner className={cn("size-4", className)} aria-hidden />
  }
  return children
}

/** Compact spinner + optional label for toolbars and inline status. */
export function InlineLoader({
  label = "Loading",
  className,
}: {
  label?: string
  className?: string
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 text-sm text-muted-foreground",
        className
      )}
      role="status"
      aria-live="polite"
    >
      <Spinner className="size-4 text-pn-green-700" />
      <span>{label}…</span>
    </div>
  )
}

/**
 * Centre a spinner (and optional label) inside a content region.
 * Use when a card/table is refetching but the page chrome stays put.
 */
export function SectionLoader({
  label = "Loading",
  className,
  minHeight = "12rem",
}: {
  label?: string
  className?: string
  minHeight?: string
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-xl bg-pn-ivory/60 ring-1 ring-foreground/8",
        className
      )}
      style={{ minHeight }}
      role="status"
      aria-live="polite"
    >
      <Spinner className="size-6 text-pn-green-700" />
      <p className="text-sm text-muted-foreground">{label}…</p>
    </div>
  )
}

/**
 * Full-viewport blocking loader. Prefer skeletons for route changes;
 * use this only when the user must wait before any interaction
 * (e.g. payment handoff).
 */
export function FullPageLoader({
  label = "Loading",
  className,
}: {
  label?: string
  className?: string
}) {
  return (
    <div
      className={cn(
        "fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-background/80 backdrop-blur-sm",
        className
      )}
      role="status"
      aria-live="assertive"
      aria-busy="true"
    >
      <Spinner className="size-8 text-pn-green-700" />
      <p className="text-sm font-medium text-foreground">{label}…</p>
    </div>
  )
}
