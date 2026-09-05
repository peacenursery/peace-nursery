import { cn } from "@/lib/utils"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      // Decorative by definition: the loading state announces itself once via
      // a live region, not once per placeholder block.
      aria-hidden
      className={cn("animate-pulse rounded-md bg-pn-sage-200", className)}
      {...props}
    />
  )
}

export { Skeleton }
