"use client"

import { useRouter } from "next/navigation"
import { updateReturnRequestStatus } from "@/lib/actions/returns"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "sonner"

const RETURN_STATUSES = ["APPROVED", "REJECTED", "COMPLETED"] as const

export function ReturnActions({
  requestId,
  currentStatus,
}: {
  requestId: string
  currentStatus: string
}) {
  const router = useRouter()

  async function handleChange(newStatus: string) {
    try {
      await updateReturnRequestStatus(requestId, newStatus)
      router.refresh()
      toast.success(`Return request ${newStatus.toLowerCase()}`)
    } catch {
      toast.error("Failed to update return request")
    }
  }

  if (currentStatus === "COMPLETED" || currentStatus === "REJECTED") {
    return null
  }

  return (
    <Select onValueChange={(v: string | null) => v && handleChange(v)}>
      <SelectTrigger
        size="sm"
        className="w-32.5"
        aria-label="Decide this return request"
      >
        <SelectValue placeholder="Decide…" />
      </SelectTrigger>
      <SelectContent>
        {RETURN_STATUSES.filter((s) => s !== currentStatus).map((status) => (
          <SelectItem key={status} value={status}>
            {status.charAt(0) + status.slice(1).toLowerCase()}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
