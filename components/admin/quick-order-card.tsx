"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { updateOrderStatus } from "@/lib/actions/orders"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { ChevronRight, Clock } from "lucide-react"
import { toast } from "sonner"
import { ORDER_STATUSES, ORDER_STEP_LABELS } from "@/lib/constants"

// Advances along the shared ORDER_STATUSES vocabulary. This board used to
// write PACKED then SHIPPED, neither of which existed in ORDER_STATUSES, so
// the order fell out of both the admin dropdown and the customer timeline.
const QUICK_STATUS_FLOW: Record<string, string> = {
  [ORDER_STATUSES.CONFIRMED]: ORDER_STATUSES.PROCESSING,
  [ORDER_STATUSES.PROCESSING]: ORDER_STATUSES.PACKED,
  [ORDER_STATUSES.PACKED]: ORDER_STATUSES.OUT_FOR_DELIVERY,
}

const STATUS_LABELS = ORDER_STEP_LABELS.QUICK

function timeAgo(date: Date): string {
  const ms = Date.now() - new Date(date).getTime()
  const mins = Math.floor(ms / 60000)
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ${mins % 60}m ago`
  return `${Math.floor(hrs / 24)}d ago`
}

interface QuickOrderCardProps {
  orderId: string
  orderNumber: string
  itemsCount: number
  customerName: string
  status: string
  createdAt: Date
}

export function QuickOrderCard({
  orderId,
  orderNumber,
  itemsCount,
  customerName,
  status,
  createdAt,
}: QuickOrderCardProps) {
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  const nextStatus = QUICK_STATUS_FLOW[status]
  const nextLabel = nextStatus ? STATUS_LABELS[nextStatus] ?? nextStatus : null

  async function advanceStatus() {
    if (!nextStatus) return
    setLoading(true)
    try {
      await updateOrderStatus(orderId, nextStatus)
      router.refresh()
      toast.success(`Order ${orderNumber} → ${nextLabel}`)
    } catch {
      toast.error("Failed to update order")
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card className="transition-shadow hover:shadow-md">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="font-mono text-sm font-medium">{orderNumber}</span>
          <Badge variant="outline" className="text-xs">
            {STATUS_LABELS[status] ?? status}
          </Badge>
        </div>

        <div className="text-sm text-muted-foreground">{customerName}</div>

        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{itemsCount} item{itemsCount !== 1 ? "s" : ""}</span>
          <span className="flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {timeAgo(createdAt)}
          </span>
        </div>

        {nextStatus && (
          <Button
            size="sm"
            className="w-full"
            disabled={loading}
            onClick={advanceStatus}
          >
            {loading ? "Updating..." : `Move to ${nextLabel}`}
            {!loading && <ChevronRight className="ml-1 h-4 w-4" />}
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
