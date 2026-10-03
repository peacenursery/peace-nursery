"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { updateOrderStatus } from "@/lib/actions/orders"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { InlineLoader } from "@/components/ui/loaders"
import { ORDER_STATUSES, orderStatusLabel } from "@/lib/constants"

/**
 * Move an order along.
 *
 * Labels come from `ORDER_STEP_LABELS` in the order's own commerce mode, so
 * an operator sees "Picking" on a Quick order and "Processing" on a standard
 * one — the same words the customer is shown. It used to print the raw enum
 * with underscores swapped for spaces.
 *
 * `onValueChange` returns `string | null`, so the null is guarded before it
 * ever reaches the server action.
 */
export function OrderStatusDropdown({
  orderId,
  currentStatus,
  commerceMode = "STANDARD",
}: {
  orderId: string
  currentStatus: string
  commerceMode?: string
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  function handleChange(newStatus: string | null) {
    if (!newStatus || newStatus === currentStatus) return

    startTransition(async () => {
      try {
        await updateOrderStatus(orderId, newStatus)
        router.refresh()
        toast.success(
          `Moved to ${orderStatusLabel(newStatus, commerceMode).toLowerCase()}`
        )
      } catch {
        toast.error("Could not update that order")
      }
    })
  }

  return (
    <div className="flex items-center gap-2">
      <Select
        value={currentStatus}
        onValueChange={handleChange}
        disabled={pending}
      >
        <SelectTrigger
          size="sm"
          className="w-[150px]"
          aria-label="Change order status"
          aria-busy={pending}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.values(ORDER_STATUSES).map((status) => (
            <SelectItem key={status} value={status}>
              {orderStatusLabel(status, commerceMode)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {pending && <InlineLoader label="Updating" className="text-xs" />}
    </div>
  )
}
