"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { ChevronRight, Clock } from "lucide-react"
import { toast } from "sonner"
import { updateOrderStatus } from "@/lib/actions/orders"
import { Button } from "@/components/ui/button"
import { ButtonSpinner } from "@/components/ui/loaders"
import { ORDER_STATUSES, ORDER_STEP_LABELS } from "@/lib/constants"
import { cn } from "@/lib/utils"

// Advances along the shared ORDER_STATUSES vocabulary. This board used to
// write PACKED then SHIPPED, neither of which existed in ORDER_STATUSES, so
// the order fell out of both the admin dropdown and the customer timeline.
const QUICK_STATUS_FLOW: Record<string, string> = {
  [ORDER_STATUSES.CONFIRMED]: ORDER_STATUSES.PROCESSING,
  [ORDER_STATUSES.PROCESSING]: ORDER_STATUSES.PACKED,
  [ORDER_STATUSES.PACKED]: ORDER_STATUSES.OUT_FOR_DELIVERY,
}

const STATUS_LABELS = ORDER_STEP_LABELS.QUICK

interface QuickOrderCardProps {
  orderId: string
  orderNumber: string
  itemsCount: number
  customerName: string
  status: string
  /** Wall-clock time the order was placed, formatted server-side in IST. */
  placedAt: string
  /** Age in minutes at render time, also computed server-side. */
  ageMinutes: number
  /** The zone's Quick promise, so a card can show when it is running late. */
  promiseMinutes: number
}

export function QuickOrderCard({
  orderId,
  orderNumber,
  itemsCount,
  customerName,
  status,
  placedAt,
  ageMinutes,
  promiseMinutes,
}: QuickOrderCardProps) {
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  const nextStatus = QUICK_STATUS_FLOW[status]
  const nextLabel = nextStatus ? (STATUS_LABELS[nextStatus] ?? nextStatus) : null
  const late = ageMinutes > promiseMinutes

  function advanceStatus() {
    if (!nextStatus) return
    startTransition(async () => {
      try {
        await updateOrderStatus(orderId, nextStatus)
        router.refresh()
        toast.success(`${orderNumber} moved to ${nextLabel?.toLowerCase()}`)
      } catch {
        toast.error("Could not update that order")
      }
    })
  }

  return (
    <article
      className={cn(
        "rounded-xl bg-pn-ivory p-4 ring-1 transition-shadow hover:shadow-pn-sm",
        late ? "ring-pn-warning" : "ring-foreground/8"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="font-mono text-sm font-medium">{orderNumber}</span>
        {/* Late is stated in words as well as by the ring, and the promise it
            is being measured against is named rather than implied. */}
        {late && (
          <span className="inline-flex items-center gap-1 rounded-full bg-pn-warning-tint px-2 py-0.5 text-[0.6875rem] font-semibold text-pn-warning-ink">
            <Clock className="size-3" aria-hidden />
            Past {promiseMinutes} min
          </span>
        )}
      </div>

      <p className="mt-1 text-sm text-muted-foreground">{customerName}</p>

      <p className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {itemsCount} item{itemsCount !== 1 ? "s" : ""}
        </span>
        <span>
          {placedAt} · {ageMinutes} min ago
        </span>
      </p>

      {nextStatus && (
        <Button
          size="lg"
          className="mt-4 w-full"
          disabled={pending}
          aria-busy={pending}
          onClick={advanceStatus}
        >
          {pending ? "Updating…" : `Move to ${nextLabel}`}
          <ButtonSpinner pending={pending}>
            <ChevronRight data-icon="inline-end" />
          </ButtonSpinner>
        </Button>
      )}
    </article>
  )
}
