import { Skeleton } from "@/components/ui/skeleton";

/**
 * Every admin page is `force-dynamic` and hits the database, so navigating
 * between them left a blank pane. This mirrors the shared page shape: a
 * heading, a filter row and a table panel.
 */
export default function AdminLoading() {
  return (
    <>
      <p className="sr-only" role="status">
        Loading
      </p>

      <div>
        <Skeleton className="h-7 w-48" />
        <Skeleton className="mt-2 h-4 w-80 max-w-full" />
      </div>

      <div className="overflow-hidden rounded-xl bg-pn-ivory ring-1 ring-foreground/8">
        <div className="flex flex-wrap gap-2 border-b border-border p-4">
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-8 w-20 rounded-full" />
          <Skeleton className="h-8 w-24 rounded-full" />
          <Skeleton className="h-8 w-20 rounded-full" />
        </div>
        <div className="space-y-3 p-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      </div>
    </>
  );
}
