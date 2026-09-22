import { Skeleton } from "@/components/ui/skeleton";

/**
 * The product-page loading skeleton.
 *
 * This used to be `app/(customer)/shop/[slug]/loading.tsx`. A `loading.tsx`
 * wraps its whole route segment in a Suspense boundary, which means the
 * response starts streaming with a 200 before the page component has run — so
 * the `notFound()` for a product that does not exist could no longer change the
 * status, and every dead product URL answered 200 with the not-found UI. Search
 * engines read that as a live page and index it.
 *
 * Kept as a component rather than deleted so it can be used as an explicit
 * <Suspense fallback> around genuinely slow sub-trees, where streaming is a
 * choice rather than something imposed on the whole route.
 */
export function ProductSkeleton() {
  return (
    <div className="pn-container pn-section-tight">
      <p className="sr-only" role="status">
        Loading
      </p>

      <Skeleton className="h-4 w-40" />

      <div className="mt-6 grid gap-10 md:grid-cols-2 md:gap-14">
        <Skeleton className="pn-arch aspect-4/5 w-full" />

        <div>
          <Skeleton className="h-3 w-20 rounded-full" />
          <Skeleton className="mt-4 h-10 w-3/4" />
          <Skeleton className="mt-4 h-6 w-full" />
          <Skeleton className="mt-6 h-5 w-56" />

          <div className="mt-8 flex gap-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-11 w-28 rounded-inset" />
            ))}
          </div>

          <Skeleton className="mt-6 h-8 w-32" />
          <Skeleton className="mt-6 h-11 w-48 rounded-lg" />
          <Skeleton className="mt-8 h-32 w-full rounded-card" />
        </div>
      </div>
    </div>
  );
}
