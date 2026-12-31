"use client"

import { Button } from "@/components/ui/button"
import { errorReference } from "@/lib/user-error"

/**
 * The admin had no error boundary either, so a failed query anywhere under
 * /admin showed the framework default with no way back.
 *
 * Deliberately plainer than the customer one: this reader is staff, and the
 * digest is the thing they need to quote.
 */
export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <div className="rounded-xl bg-pn-ivory p-8 ring-1 ring-foreground/8">
      <h1 className="text-lg font-semibold">This page did not load</h1>
      <p className="mt-2 max-w-prose text-sm text-muted-foreground">
        Something failed on the server. Retrying is usually enough — if it is
        not, the reference below identifies this exact failure in the logs.
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={reset}>
          Try again
        </Button>
        {errorReference(error) && (
          <code className="rounded bg-pn-neutral-200 px-2 py-1 font-mono text-xs">
            {errorReference(error)}
          </code>
        )}
      </div>
    </div>
  )
}
