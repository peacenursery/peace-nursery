import { Skeleton } from "@/components/ui/skeleton";

/**
 * Every shop page is `force-dynamic` and hits the database, so there was a
 * blank gap on navigation with nothing to look at. The skeleton mirrors the
 * real grid — same arch, same card padding — so nothing shifts when the data
 * lands.
 */
export default function ShopLoading() {
  return (
    <div className="pn-container py-10 md:py-16">
      <p className="sr-only" role="status">
        Loading
      </p>

      <Skeleton className="h-3 w-24 rounded-full" />
      <Skeleton className="mt-4 h-9 w-80 max-w-full" />
      <Skeleton className="mt-4 h-5 w-96 max-w-full" />

      <div className="mt-8 flex flex-wrap gap-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-11 w-28 rounded-full" />
        ))}
      </div>

      <div className="mt-10 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="rounded-2xl bg-pn-ivory p-2 ring-1 ring-foreground/8"
          >
            <Skeleton className="pn-arch aspect-4/5 w-full" />
            <div className="space-y-2 px-2 pt-3 pb-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/3" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
