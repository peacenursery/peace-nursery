"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import {
  MoreHorizontal,
  Pencil,
  Play,
  Pause,
  Copy,
  Archive,
} from "lucide-react"
import {
  publishRule,
  pauseRule,
  archiveRule,
  duplicateRule,
} from "@/lib/actions/rules"
import { toast } from "sonner"

interface RuleActionsProps {
  ruleId: string
  ruleStatus: string
}

export function RuleActions({ ruleId, ruleStatus }: RuleActionsProps) {
  const router = useRouter()
  const [archiving, setArchiving] = useState(false)

  async function handlePublish() {
    try {
      await publishRule(ruleId)
      router.refresh()
      toast.success("Rule published")
    } catch {
      toast.error("Failed to publish rule")
    }
  }

  async function handlePause() {
    try {
      await pauseRule(ruleId)
      router.refresh()
      toast.success("Rule paused")
    } catch {
      toast.error("Failed to pause rule")
    }
  }

  async function handleDuplicate() {
    try {
      await duplicateRule(ruleId)
      router.refresh()
      toast.success("Rule duplicated")
    } catch {
      toast.error("Failed to duplicate rule")
    }
  }

  return (
    <>
    <ConfirmDialog
      open={archiving}
      onOpenChange={setArchiving}
      title="Archive this rule?"
      confirm="Archive rule"
      destructive
      onConfirm={async () => {
        await archiveRule(ruleId)
        router.refresh()
        toast.success("Rule archived")
      }}
    >
      {ruleStatus === "ACTIVE" ? "It's changing prices now and stops straight away." : "It isn't in use now, so no price changes."} Past orders keep what they paid.
    </ConfirmDialog>
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" />}>
        <MoreHorizontal className="h-4 w-4" />
        <span className="sr-only">Actions</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem render={<Link href={`/admin/rules/${ruleId}`} />}>
          <Pencil /> Edit
        </DropdownMenuItem>
        {ruleStatus !== "ACTIVE" && ruleStatus !== "ARCHIVED" && (
          <DropdownMenuItem onClick={handlePublish}>
            <Play /> Publish
          </DropdownMenuItem>
        )}
        {ruleStatus === "ACTIVE" && (
          <DropdownMenuItem onClick={handlePause}>
            <Pause /> Pause
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={handleDuplicate}>
          <Copy /> Duplicate
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {ruleStatus !== "ARCHIVED" && (
          <DropdownMenuItem variant="destructive" onClick={() => setArchiving(true)}>
            <Archive /> Archive
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
    </>
  )
}
