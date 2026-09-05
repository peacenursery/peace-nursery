"use client"

import { useRouter } from "next/navigation"
import {
  deleteContentBlock,
  toggleContentBlock,
} from "@/lib/actions/content"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { ContentForm } from "@/components/admin/content-form"
import { Pencil, Trash2 } from "lucide-react"
import { toast } from "sonner"
import type { getAllContentBlocks } from "@/lib/actions/content"

// Derived from the action that produces it rather than restated, so a schema
// change surfaces here as a type error instead of being swallowed by `any`.
type ContentBlock = Awaited<ReturnType<typeof getAllContentBlocks>>[number]

interface ContentActionsProps {
  blockId: string
  isActive: boolean
  block: ContentBlock
  mode?: "toggle" | "actions"
}

export function ContentActions({
  blockId,
  isActive,
  block,
  mode = "toggle",
}: ContentActionsProps) {
  const router = useRouter()

  async function handleToggle() {
    try {
      await toggleContentBlock(blockId)
      router.refresh()
    } catch {
      toast.error("Failed to toggle content block")
    }
  }

  async function handleDelete() {
    if (!confirm("Delete this content block?")) return
    try {
      await deleteContentBlock(blockId)
      router.refresh()
      toast.success("Content block deleted")
    } catch {
      toast.error("Failed to delete content block")
    }
  }

  if (mode === "toggle") {
    return (
      <Checkbox
        checked={isActive}
        onCheckedChange={handleToggle}
      />
    )
  }

  return (
    <div className="flex items-center gap-1">
      <ContentForm
        initialData={{
          id: block.id,
          type: block.type,
          title: block.title,
          subtitle: block.subtitle,
          image: block.image,
          link: block.link,
          page: block.page,
          sortOrder: block.sortOrder,
          isActive: block.isActive,
          startDate: block.startDate
            ? new Date(block.startDate).toISOString().slice(0, 16)
            : null,
          endDate: block.endDate
            ? new Date(block.endDate).toISOString().slice(0, 16)
            : null,
        }}
        trigger={
          <Button variant="ghost" size="icon" aria-label={`Edit ${block.title}`}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        }
      />
      <Button
        variant="ghost"
        size="icon"
        onClick={handleDelete}
        aria-label={`Delete ${block.title}`}
      >
        <Trash2 className="size-4 text-destructive" aria-hidden />
      </Button>
    </div>
  )
}
