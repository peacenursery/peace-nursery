"use client"

import { useRouter } from "next/navigation"
import { moderateReview } from "@/lib/actions/reviews"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { UserError } from "@/lib/user-error"
import { Check, X } from "lucide-react"
import { toast } from "sonner"

export function ReviewActions({ reviewId }: { reviewId: string }) {
  const router = useRouter()

  async function decide(approved: boolean) {
    const result = await moderateReview(reviewId, approved)
    if (!result.success) throw new UserError(result.error ?? "Couldn't save that")
    toast.success(approved ? "Review is on the product page" : "Review kept off the product page")
    router.refresh()
  }

  return (
    <div className="flex items-center gap-2">
      <ConfirmDialog
        trigger={
          <Button className="h-11 md:h-8">
            <Check data-icon="inline-start" />
            Approve
          </Button>
        }
        title="Show this review to shoppers?"
        confirm="Approve review"
        onConfirm={() => decide(true)}
      >
        It appears on the product page and counts towards its star rating.
      </ConfirmDialog>
      <ConfirmDialog
        trigger={
          <Button variant="outline" className="h-11 md:h-8">
            <X data-icon="inline-start" />
            Reject
          </Button>
        }
        title="Reject this review?"
        confirm="Reject review"
        destructive
        onConfirm={() => decide(false)}
      >
        Shoppers won&apos;t see it, and it won&apos;t count towards the star rating.
      </ConfirmDialog>
    </div>
  )
}
