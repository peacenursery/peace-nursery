"use client"

import { useRouter } from "next/navigation"
import { updateOrderStatus } from "@/lib/actions/orders"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ORDER_STATUSES } from "@/lib/constants"
import { toast } from "sonner"

export function OrderStatusDropdown({
  orderId,
  currentStatus,
}: {
  orderId: string
  currentStatus: string
}) {
  const router = useRouter()

  async function handleChange(newStatus: string) {
    try {
      await updateOrderStatus(orderId, newStatus)
      router.refresh()
      toast.success(`Order status updated to ${newStatus}`)
    } catch {
      toast.error("Failed to update order status")
    }
  }

  return (
    <Select value={currentStatus} onValueChange={(val) => val && handleChange(val)}>
      <SelectTrigger size="sm" className="w-[150px]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.values(ORDER_STATUSES).map((status) => (
          <SelectItem key={status} value={status}>
            {status.replace(/_/g, " ")}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
