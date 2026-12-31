"use client"

import { useRouter } from "next/navigation"
import {
  deleteContentBlock,
  toggleContentBlock,
} from "@/lib/actions/content"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { Checkbox } from "@/components/ui/checkbox"
import { ContentForm } from "@/components/admin/content-form"
import { Pencil, Trash2 } from "lucide-react"
import { toast } from "sonner"
import type { getAllContentBlocks } from "@/lib/actions/content"

// Derived from the action that produces it rather than restated, so a schema
// change surfaces here as a type error instead of being swallowed by `any`.
type ContentBlock = Awaited<ReturnType<typeof getAllContentBlocks>>[number]

/** A date as the datetime-local box wants it: the admin's own clock, not UTC. */
const localInput = (d: Date | null) =>
  d ? new Date(new Date(d).getTime() - new Date(d).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : null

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

  if (mode === "toggle") {
    return (
      <Checkbox
        checked={isActive}
        onCheckedChange={handleToggle}
        aria-label={`Show ${block.title}`}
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
          ctaLabel: (block.content as { ctaLabel?: string } | null)?.ctaLabel ?? null,
          page: block.page,
          sortOrder: block.sortOrder,
          isActive: block.isActive,
          startDate: localInput(block.startDate),
          endDate: localInput(block.endDate),
        }}
        trigger={
          <Button variant="ghost" size="icon" aria-label={`Edit ${block.title}`}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        }
      />
      <ConfirmDialog
        trigger={
          <Button variant="ghost" size="icon" aria-label={`Delete ${block.title}`}>
            <Trash2 className="size-4 text-destructive" aria-hidden />
          </Button>
        }
        title={`Delete ${block.title}?`}
        confirm="Delete it"
        destructive
        onConfirm={async () => {
          await deleteContentBlock(blockId)
          router.refresh()
          toast.success("Content block deleted")
        }}
      >
        {isActive ? "It's on the site now and comes off straight away." : "It isn't on the site now."} This can&apos;t be undone.
      </ConfirmDialog>
    </div>
  )
}
