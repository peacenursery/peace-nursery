"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { resolveComplaint } from "@/lib/actions/returns"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { ButtonSpinner } from "@/components/ui/loaders"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { errorText } from "@/lib/user-error"

const DECISIONS = {
  REPLACE: "Send a replacement",
  REFUND: "Refund in full",
  PARTIAL: "Refund part",
  REJECT: "Reject",
} as const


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
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  if (currentStatus !== "PENDING") return null

  const refund = resolution === "REFUND" ? valueRupees : resolution === "PARTIAL" ? Number(amount) || 0 : 0

  function submit() {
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
        setOpen(false)
        router.refresh()
      } catch (error) {
        toast.error(errorText(error, "Could not save"))
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm">Decide</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Decide this complaint</DialogTitle>
          <DialogDescription>The complained items were worth ₹{valueRupees.toLocaleString("en-IN")}. The customer reads your note.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <div className="space-y-1.5">
            <Label>What the customer gets</Label>
            <Select items={DECISIONS} value={resolution} onValueChange={(v) => v && setResolution(v as keyof typeof DECISIONS)}>
              <SelectTrigger aria-label="Decision" className="w-full">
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
          </div>
          {resolution === "PARTIAL" && (
            <div className="space-y-1.5">
              <Label htmlFor={`refund-${requestId}`}>Amount to refund (₹)</Label>
              <Input
                id={`refund-${requestId}`}
                placeholder={`up to ${valueRupees.toLocaleString("en-IN")}`}
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
          )}
          {resolution !== "REJECT" && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={atFault} onCheckedChange={(checked: boolean) => setAtFault(checked)} />
              The outlet was at fault{partner ? " (they're charged it back)" : ""}
            </label>
          )}
          <div className="space-y-1.5">
            <Label htmlFor={`note-${requestId}`}>Note for the customer</Label>
            <Input id={`note-${requestId}`} value={notes} onChange={(e) => setNotes(e.target.value)} required />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant={resolution === "REJECT" ? "destructive" : "default"} disabled={pending || !notes.trim()}>
              <ButtonSpinner pending={pending} />
              {refund > 0 ? `Refund ₹${refund.toLocaleString("en-IN")}` : resolution === "REJECT" ? "Reject" : "Send replacement"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
