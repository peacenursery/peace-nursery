"use client"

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

  async function handleArchive() {
    if (!confirm("Are you sure you want to archive this rule?")) return
    try {
      await archiveRule(ruleId)
      router.refresh()
      toast.success("Rule archived")
    } catch {
      toast.error("Failed to archive rule")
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
          <DropdownMenuItem variant="destructive" onClick={handleArchive}>
            <Archive /> Archive
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
