"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { assignTicket } from "@/lib/actions/support"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import { InlineLoader } from "@/components/ui/loaders"

const UNASSIGNED = "__unassigned__"

/**
 * `assignTicket` existed with no caller, so a support queue shared by twelve
 * staff roles had no way to say who was dealing with what.
 *
 * The action sets status to ASSIGNED when someone is picked and back to OPEN
 * when cleared, so unassigning genuinely returns the ticket to the queue
 * rather than leaving it in a state nobody is watching.
 */
export function TicketAssign({
  ticketId,
  assignedTo,
  staff,
  stacked = false,
}: {
  stacked?: boolean
  ticketId: string
  assignedTo: string | null
  staff: { id: string; name: string; roles: string[] }[]
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  function handleChange(value: string | null) {
    // `onValueChange` returns `string | null` — guard before it reaches the
    // action, which takes `string | null` meaning something different.
    if (value === null) return

    const next = value === UNASSIGNED ? null : value
    if (next === assignedTo) return

    startTransition(async () => {
      try {
        await assignTicket(ticketId, next)
        router.refresh()
        toast.success(
          next
            ? `Assigned to ${staff.find((s) => s.id === next)?.name ?? "them"}`
            : "Returned to the queue"
        )
      } catch {
        toast.error("Could not reassign that ticket")
      }
    })
  }

  return (
    <div className={stacked ? "space-y-1.5" : "flex items-center gap-2"}>
      <Label id="ticket-assignee" className="text-muted-foreground">
        Handled by
      </Label>
        <Select
          items={{
            [UNASSIGNED]: "Nobody yet",
            ...Object.fromEntries(staff.map((p) => [p.id, p.name])),
          }}
          value={assignedTo ?? UNASSIGNED}
          onValueChange={handleChange}
          disabled={pending}
        >
          <SelectTrigger
            size="sm"
            className={stacked ? "w-full" : "w-56"}
            aria-labelledby="ticket-assignee"
            aria-busy={pending}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={UNASSIGNED}>Nobody yet</SelectItem>
            {staff.map((person) => (
              <SelectItem key={person.id} value={person.id}>
                {person.name}
                {person.roles.length > 0 && ` · ${person.roles[0]}`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      {pending && <InlineLoader label="Updating" className="text-xs" />}
    </div>
  )
}
