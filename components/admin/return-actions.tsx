"use client"

import { useState } from "react"
import { resolveComplaint } from "@/lib/actions/returns"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { EditSheet } from "@/components/shared/edit-sheet"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { UserError } from "@/lib/user-error"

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

  if (currentStatus !== "PENDING") return null

  const refund = resolution === "REFUND" ? valueRupees : resolution === "PARTIAL" ? Number(amount) || 0 : 0

  async function save() {
    if (resolution === "PARTIAL" && !(refund > 0 && refund <= valueRupees))
      throw new UserError(`Enter an amount up to ₹${valueRupees.toLocaleString("en-IN")}`)
    await resolveComplaint({
      id: requestId,
      resolution,
      ...(resolution === "PARTIAL" ? { amount: refund } : {}),
      outletAtFault: atFault,
      notes,
    })
    return "Decided. The customer has been told."
  }

  return (
    <EditSheet
      trigger={<Button className="h-11 md:h-8">Decide</Button>}
      title="Decide this complaint"
      description={`The complained items were worth ₹${valueRupees.toLocaleString("en-IN")}. The customer reads your note.`}
      dirty={!!(notes || amount || atFault) || resolution !== "REFUND"}
      reset={() => {
        setResolution("REFUND")
        setAmount("")
        setAtFault(false)
        setNotes("")
      }}
      save={save}
      label={refund > 0 ? `Refund ₹${refund.toLocaleString("en-IN")}` : resolution === "REJECT" ? "Reject complaint" : resolution === "PARTIAL" ? "Enter an amount" : "Send replacement"}
      destructive={resolution === "REJECT"}
      disabled={!notes.trim() || (resolution === "PARTIAL" && refund <= 0)}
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
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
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
        <Textarea id={`note-${requestId}`} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} required />
      </div>
    </EditSheet>
  )
}
