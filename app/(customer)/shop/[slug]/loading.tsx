import { Skeleton } from "@/components/ui/skeleton";

export default function ProductLoading() {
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
