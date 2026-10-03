import { Skeleton } from "@/components/ui/skeleton"
import { InlineLoader } from "@/components/ui/loaders"

/**
 * Route-level admin skeletons (`loading.tsx`).
 *
 * Use these for Next.js navigations — they mirror the destination page shape.
 * For in-page mutations use ButtonSpinner / SectionLoader / FullPageLoader
 * from `@/components/ui/loaders` instead.
 */

function LoadingChrome({ label = "Loading" }: { label?: string }) {
  return <InlineLoader label={label} />
}

/** List pages: heading, optional stats, filter row, table rows. */
export function AdminListSkeleton({
  rows = 6,
  withStats = false,
  label = "Loading",
}: {
  rows?: number
  withStats?: boolean
  label?: string
}) {
  return (
    <div className="space-y-6">
      <LoadingChrome label={label} />

      <div>
        <Skeleton className="h-7 w-48" />
        <Skeleton className="mt-2 h-4 w-80 max-w-full" />
      </div>

      {withStats && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      )}

      <div className="overflow-hidden rounded-xl bg-pn-ivory ring-1 ring-foreground/8">
        <div className="flex flex-wrap gap-2 border-b border-border p-4">
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-8 w-20 rounded-full" />
          <Skeleton className="h-8 w-24 rounded-full" />
          <Skeleton className="h-8 w-20 rounded-full" />
        </div>
        <div className="space-y-3 p-5">
          {Array.from({ length: rows }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      </div>
    </div>
  )
}

/** Create / edit forms: heading, tab strip, card fields, action buttons. */
export function AdminFormSkeleton({
  tabs = 5,
  label = "Loading form",
}: {
  tabs?: number
  label?: string
}) {
  return (
    <div className="space-y-6">
      <LoadingChrome label={label} />

      <div>
        <Skeleton className="h-7 w-56" />
        <Skeleton className="mt-2 h-4 w-72 max-w-full" />
      </div>

      {tabs > 0 && (
        <div className="flex flex-wrap gap-2 border-b border-border pb-2">
          {Array.from({ length: tabs }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-20" />
          ))}
        </div>
      )}

      <div className="space-y-4 rounded-xl bg-pn-ivory p-5 ring-1 ring-foreground/8">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-9 w-full" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-9 w-full" />
          </div>
        </div>
        <div className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-24 w-full" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-9 w-full" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-9 w-full" />
          </div>
        </div>
      </div>

      <div className="flex gap-3">
        <Skeleton className="h-9 w-28" />
        <Skeleton className="h-9 w-36" />
      </div>
    </div>
  )
}

/** Detail pages with a side panel / secondary card. */
export function AdminDetailSkeleton({
  label = "Loading details",
}: {
  label?: string
}) {
  return (
    <div className="space-y-6">
      <LoadingChrome label={label} />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Skeleton className="h-7 w-56" />
          <Skeleton className="mt-2 h-4 w-64 max-w-full" />
        </div>
        <Skeleton className="h-8 w-24 rounded-full" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <div className="space-y-3 rounded-xl bg-pn-ivory p-5 ring-1 ring-foreground/8">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
        <div className="space-y-3 rounded-xl bg-pn-ivory p-5 ring-1 ring-foreground/8">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      </div>
    </div>
  )
}
