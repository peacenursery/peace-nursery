"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { moderateReview } from "@/lib/actions/reviews"
import { Button } from "@/components/ui/button"
import { Check, X } from "lucide-react"
import { toast } from "sonner"

export function ReviewActions({ reviewId }: { reviewId: string }) {
  const [loading, setLoading] = useState<"approve" | "reject" | null>(null)
  const router = useRouter()

  async function handle(approved: boolean) {
    const action = approved ? "approve" : "reject"
    setLoading(action as "approve" | "reject")
    try {
      await moderateReview(reviewId, approved)
      router.refresh()
      toast.success(`Review ${approved ? "approved" : "rejected"}`)
    } catch {
      toast.error(`Failed to ${action} review`)
    } finally {
      setLoading(null)
    }
  }

  return (
    // Words, not two coloured icons. Approving and rejecting a customer's
    // review are not reversible from this screen, and a bare tick and cross
    // with no accessible name is a coin flip for anyone using a screen reader.
    <div className="flex items-center gap-1.5">
      <Button
        size="sm"
        variant="outline"
        className="text-pn-success-ink"
        disabled={loading !== null}
        onClick={() => handle(true)}
      >
        <Check data-icon="inline-start" />
        {loading === "approve" ? "Approving…" : "Approve"}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="text-muted-foreground hover:text-destructive"
        disabled={loading !== null}
        onClick={() => handle(false)}
      >
        <X data-icon="inline-start" />
        {loading === "reject" ? "Rejecting…" : "Reject"}
      </Button>
    </div>
  )
}
