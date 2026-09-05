import { cn } from "@/lib/utils";

/**
 * A two-leaf sprig drawn from the logo's own leaf silhouette, at the ~1.75px
 * stroke weight the brand's icon language specifies.
 *
 * It is code rather than an asset on purpose: it has to sit inside empty image
 * wells at every size on every page, and no illustration set exists yet.
 */
export function LeafMark({
  className,
  strokeWidth = 1.6,
}: {
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
      className={cn("size-6", className)}
    >
      <path d="M12 21V8.5" />
      <path d="M12 12.5C12 8.4 9.3 5.3 5 4.8c-.5 4.1 2.2 7.7 7 7.7Z" />
      <path d="M12 16c0-3.7 2.4-6.5 6.2-7 .5 3.7-1.9 7-6.2 7Z" />
    </svg>
  );
}

/**
 * The logo's rule-and-leaf divider, reused as the section separator.
 */
export function LeafRule({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn("flex items-center gap-3 opacity-50", className)}
    >
      <span className="h-px flex-1 bg-current" />
      <LeafMark className="size-4 shrink-0" />
      <span className="h-px flex-1 bg-current" />
    </div>
  );
}
