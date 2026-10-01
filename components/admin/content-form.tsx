"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  createContentBlock,
  updateContentBlock,
} from "@/lib/actions/content"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Plus, Pencil } from "lucide-react"
import { toast } from "sonner"
import { QUICK_COMMERCE_ENABLED } from "@/lib/constants"

const CONTENT_TYPES = ["HERO", "BANNER", "SECTION", "PROMO", "ANNOUNCEMENT"] as const
// "global" ANNOUNCEMENT blocks feed the header marquee, which runs on every
// customer page. Blocks of any other type on "global" are not rendered
// anywhere — the marquee is a strip of one-liners, not a band.
const CONTENT_PAGES = [
  "home",
  "shop",
  ...(QUICK_COMMERCE_ENABLED ? (["quick"] as const) : []),
  "global",
] as const

interface ContentBlockData {
  id?: string
  type: string
  title: string
  subtitle?: string | null
  image?: string | null
  link?: string | null
  page: string
  sortOrder: number
  isActive: boolean
  startDate?: string | null
  endDate?: string | null
}

export function ContentForm({
  initialData,
  trigger,
}: {
  initialData?: ContentBlockData
  trigger?: React.ReactNode
}) {
  const isEdit = !!initialData?.id
  const [open, setOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const router = useRouter()

  const [type, setType] = useState(initialData?.type ?? "BANNER")
  const [title, setTitle] = useState(initialData?.title ?? "")
  const [subtitle, setSubtitle] = useState(initialData?.subtitle ?? "")
  const [image, setImage] = useState(initialData?.image ?? "")
  const [link, setLink] = useState(initialData?.link ?? "")
  const [page, setPage] = useState(initialData?.page ?? "home")
  const [sortOrder, setSortOrder] = useState(initialData?.sortOrder ?? 0)
  const [isActive, setIsActive] = useState(initialData?.isActive ?? true)
  const [startDate, setStartDate] = useState(initialData?.startDate ?? "")
  const [endDate, setEndDate] = useState(initialData?.endDate ?? "")

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!title) return
    setSubmitting(true)

    const data = {
      type,
      title,
      subtitle: subtitle || undefined,
      image: image || undefined,
      link: link || undefined,
      page,
      sortOrder,
      isActive,
      startDate: startDate ? new Date(startDate) : undefined,
      endDate: endDate ? new Date(endDate) : undefined,
    }

    try {
      if (isEdit && initialData?.id) {
        await updateContentBlock(initialData.id, data)
        toast.success("Content block updated")
      } else {
        await createContentBlock(data)
        toast.success("Content block created")
      }
      setOpen(false)
      router.refresh()
    } catch {
      toast.error(isEdit ? "Failed to update" : "Failed to create")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger ? (
        <DialogTrigger render={trigger as React.ReactElement} />
      ) : (
        <DialogTrigger render={<Button />}>
          <Plus />
          Add Content Block
        </DialogTrigger>
      )}
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit" : "Add"} Content Block</DialogTitle>
          <DialogDescription>
            {isEdit ? "Update the content block details." : "Create a new content block."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label id="content-type">Type</Label>
              <Select value={type} onValueChange={(v) => v && setType(v)}>
                <SelectTrigger aria-labelledby="content-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CONTENT_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label id="content-page">Page</Label>
              <Select value={page} onValueChange={(v) => v && setPage(v)}>
                <SelectTrigger aria-labelledby="content-page">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CONTENT_PAGES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p.charAt(0).toUpperCase() + p.slice(1)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="cb-title">Title</Label>
            <Input
              id="cb-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="cb-subtitle">Subtitle</Label>
            <Input
              id="cb-subtitle"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="cb-image">Image URL</Label>
            <Input
              id="cb-image"
              value={image}
              onChange={(e) => setImage(e.target.value)}
              placeholder="https://..."
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="cb-link">Link</Label>
            <Input
              id="cb-link"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="/shop/category-slug"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="cb-sort">Sort Order</Label>
              <Input
                id="cb-sort"
                type="number"
                value={sortOrder}
                onChange={(e) => setSortOrder(Number(e.target.value))}
              />
            </div>
            <div className="flex items-end gap-2 pb-1">
              <Checkbox
                id="cb-active"
                checked={isActive}
                onCheckedChange={(v) => setIsActive(v === true)}
              />
              <Label htmlFor="cb-active">Active</Label>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="cb-start">Start Date</Label>
              <Input
                id="cb-start"
                type="datetime-local"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cb-end">End Date</Label>
              <Input
                id="cb-end"
                type="datetime-local"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving..." : isEdit ? "Update" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
