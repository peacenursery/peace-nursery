import { Skeleton } from "@/components/ui/skeleton";

export default function AccountLoading() {
  return (
    <div className="pn-container py-10 md:py-16">
      <p className="sr-only" role="status">
        Loading
      </p>

      <div className="flex gap-1">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-11 w-28 rounded-full" />
        ))}
      </div>

      <div className="mt-8 max-w-3xl">
        <Skeleton className="h-3 w-24 rounded-full" />
        <Skeleton className="mt-4 h-9 w-64" />
        <Skeleton className="mt-8 h-24 w-full rounded-2xl" />
        <Skeleton className="mt-4 h-24 w-full rounded-2xl" />
      </div>
    </div>
  );
}
