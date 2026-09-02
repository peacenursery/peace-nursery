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
    <div className="flex items-center gap-1">
      <Button
        size="icon-sm"
        variant="ghost"
        className="text-green-600 hover:text-green-700 hover:bg-green-50"
        disabled={loading !== null}
        onClick={() => handle(true)}
      >
        <Check className="h-4 w-4" />
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        className="text-red-600 hover:text-red-700 hover:bg-red-50"
        disabled={loading !== null}
        onClick={() => handle(false)}
      >
        <X className="h-4 w-4" />
      </Button>
    </div>
  )
}
