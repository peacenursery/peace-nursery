"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { resolveComplaint } from "@/lib/actions/returns"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { ButtonSpinner } from "@/components/ui/loaders"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

const DECISIONS = {
  REPLACE: "Send a replacement",
  REFUND: "Refund in full",
  PARTIAL: "Refund part",
  REJECT: "Reject",
} as const

/** Refunds above this ask again before they go (plan §11). */
const CONFIRM_ABOVE_RUPEES = 2000

/**
 * Support's decision on a complaint: what the customer gets, whether the
 * outlet was at fault (a quality strike; a partner pays it back), and a
 * note the customer reads.
 */
export function ReturnActions({
  requestId,
  currentStatus,
  valueRupees,
  partner,
}: {
  requestId: string
  currentStatus: string
  /** What the complained lines were worth. */
  valueRupees: number
  partner: boolean
}) {
  const [resolution, setResolution] = useState<keyof typeof DECISIONS>("REFUND")
  const [amount, setAmount] = useState("")
  const [atFault, setAtFault] = useState(false)
  const [notes, setNotes] = useState("")
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  if (currentStatus !== "PENDING") return null

  const refund = resolution === "REFUND" ? valueRupees : resolution === "PARTIAL" ? Number(amount) || 0 : 0

  function submit() {
    if (refund > CONFIRM_ABOVE_RUPEES && !window.confirm(`Refund ₹${refund.toLocaleString("en-IN")}?`)) return
    startTransition(async () => {
      try {
        await resolveComplaint({
          id: requestId,
          resolution,
          ...(resolution === "PARTIAL" ? { amount: Number(amount) } : {}),
          outletAtFault: atFault,
          notes,
        })
        toast.success("Decided")
        router.refresh()
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not save")
      }
    })
  }

  return (
    <form
      className="flex w-60 flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <Select items={DECISIONS} value={resolution} onValueChange={(v) => v && setResolution(v as keyof typeof DECISIONS)}>
        <SelectTrigger size="sm" aria-label="Decision">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(DECISIONS).map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {resolution === "PARTIAL" && (
        <Input
          aria-label="Amount to refund in rupees"
          placeholder={`₹ up to ${valueRupees.toLocaleString("en-IN")}`}
          inputMode="decimal"
          className="h-8"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
        />
      )}
      {resolution !== "REJECT" && (
        <label className="flex items-center gap-2 text-xs">
          <Checkbox checked={atFault} onCheckedChange={(checked: boolean) => setAtFault(checked)} />
          Outlet at fault{partner ? " (charged back)" : ""}
        </label>
      )}
      <Input
        aria-label="Note for the customer"
        placeholder="Note for the customer"
        className="h-8"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        required
      />
      <Button type="submit" size="sm" disabled={pending || !notes.trim()}>
        <ButtonSpinner pending={pending} />
        Decide
      </Button>
    </form>
  )
}
