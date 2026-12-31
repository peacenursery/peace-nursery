"use client"

import { useState } from "react"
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
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { ORDER_STATUSES, orderStatusLabel } from "@/lib/constants"

/**
 * Move an order along.
 *
 * Labels come from `ORDER_STEP_LABELS`, the same words the customer is
 * shown. It used to print the raw enum with underscores swapped for spaces.
 *
 * `onValueChange` returns `string | null`, so the null is guarded before it
 * ever reaches the server action.
 */
export function OrderStatusDropdown({
  orderId,
  currentStatus,
}: {
  orderId: string
  currentStatus: string
}) {
  const router = useRouter()
  const [chosen, setChosen] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const cancelling = chosen === ORDER_STATUSES.CANCELLED
  const label = orderStatusLabel(chosen ?? currentStatus)

  function handleChange(next: string | null) {
    if (!next || next === currentStatus) return
    setChosen(next)
    setAsking(true)
  }

  return (
    <div className="flex items-center gap-2">
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={cancelling ? "Cancel this whole order?" : `Mark this order as ${label.toLowerCase()}?`}
        confirm={cancelling ? "Cancel order and refund" : `Mark as ${label.toLowerCase()}`}
        cancel="Leave it"
        destructive={cancelling}
        onConfirm={async () => {
          await updateOrderStatus(orderId, chosen!)
          router.refresh()
          toast.success(cancelling ? "Order cancelled" : `Marked as ${label.toLowerCase()}`)
        }}
      >
        {cancelling
          ? "The customer is told, the shops stop preparing it, the plants go back in stock and anything paid is refunded. This can't be undone."
          : `The customer is told straight away.${chosen === ORDER_STATUSES.DELIVERED ? " They earn their points, and cash on delivery is marked as collected." : ""} This doesn't move the shop's own delivery, so use it only to correct a mistake.`}
      </ConfirmDialog>
      <Select
        items={Object.fromEntries(
          Object.values(ORDER_STATUSES).map((s) => [s, orderStatusLabel(s)])
        )}
        value={currentStatus}
        onValueChange={handleChange}
      >
        <SelectTrigger
          size="sm"
          className="w-[150px]"
          aria-label="Change order status"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {/* Only a real refund makes it refunded, and nothing goes back to unpaid. */}
          {Object.values(ORDER_STATUSES).filter((s) => s === currentStatus || (s !== ORDER_STATUSES.REFUNDED && s !== ORDER_STATUSES.PENDING)).map((status) => (
            <SelectItem key={status} value={status}>
              {orderStatusLabel(status)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
