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
import { ImageField } from "@/components/admin/image-field"
import { ScaledPreview } from "@/components/admin/scaled-preview"
import { Announcement, Band } from "@/components/customer/content-block-views"
import { Plus } from "lucide-react"
import { CONTENT_TYPE_LABELS } from "@/lib/constants"
import { toast } from "sonner"
import { errorText } from "@/lib/user-error"

const TYPE_HINTS: Record<string, string> = {
  ANNOUNCEMENT: "a one-line strip",
  PROMO: "an offer band, gold",
  BANNER: "a photo band, sage",
  SECTION: "a photo band, sage",
  HERO: "a photo band, dark green",
}
// "global" ANNOUNCEMENT blocks feed the header marquee, which runs on every
// customer page. Blocks of any other type on "global" are not rendered
// anywhere — the marquee is a strip of one-liners, not a band.
const CONTENT_PAGES = ["home", "shop", "global"] as const
const PAGE_LABELS: Record<string, string> = { home: "Home", shop: "Shop", global: "Every page" }

interface ContentBlockData {
  id?: string
  type: string
  title: string
  subtitle?: string | null
  image?: string | null
  link?: string | null
  ctaLabel?: string | null
  page: string
  sortOrder: number
  isActive: boolean
  startDate?: string | null
  endDate?: string | null
}

/** Where the block lands, in words; null when it lands nowhere. */
function placement(page: string, type: string) {
  if (page === "global") return type === "ANNOUNCEMENT" ? "In the green strip along the top of every page." : null
  if (page === "home") return "On the home page, right under the first section."
  return "At the top of the shop page, above the products."
}

/** Why a block that's switched on still isn't showing, if it isn't. */
function scheduleNote(isActive: boolean, start: string, end: string) {
  if (!isActive) return "Switched off: nobody sees it until you tick Active."
  const now = Date.now()
  const fmt = (v: string) => new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
  if (start && new Date(start).getTime() > now) return `Scheduled: shows from ${fmt(start)}.`
  if (end && new Date(end).getTime() < now) return `Ended ${fmt(end)}: nobody sees it now.`
  return null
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
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  const [type, setType] = useState(initialData?.type ?? "BANNER")
  const [title, setTitle] = useState(initialData?.title ?? "")
  const [subtitle, setSubtitle] = useState(initialData?.subtitle ?? "")
  const [image, setImage] = useState(initialData?.image ?? "")
  const [link, setLink] = useState(initialData?.link ?? "")
  const [ctaLabel, setCtaLabel] = useState(initialData?.ctaLabel ?? "")
  const [page, setPage] = useState(initialData?.page ?? "home")
  const [sortOrder, setSortOrder] = useState(initialData?.sortOrder ?? 0)
  const [isActive, setIsActive] = useState(initialData?.isActive ?? true)
  const [startDate, setStartDate] = useState(initialData?.startDate ?? "")
  const [endDate, setEndDate] = useState(initialData?.endDate ?? "")

  const announcement = type === "ANNOUNCEMENT"
  const where = placement(page, type)
  const notLive = scheduleNote(isActive, startDate, endDate)
  const view = {
    type,
    title: title || "Your title here",
    subtitle: subtitle || null,
    image: image || null,
    link: link || null,
    content: ctaLabel ? { ctaLabel } : undefined,
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)

    const data = {
      type,
      title,
      subtitle: subtitle || undefined,
      image: image || undefined,
      link: link || undefined,
      content: !announcement && ctaLabel ? { ctaLabel } : {},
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
    } catch (e) {
      setError(errorText(e, "Couldn't save the block. Try again."))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger ? (
        <DialogTrigger render={trigger as React.ReactElement} />
      ) : (
        <DialogTrigger render={<Button size="sm" />}>
          <Plus data-icon="inline-start" />
          New block
        </DialogTrigger>
      )}
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit block" : "New block"}</DialogTitle>
          <DialogDescription>The preview shows it exactly as shoppers will see it.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label id="content-type">Type</Label>
                <Select value={type} onValueChange={(v) => v && setType(v)} items={CONTENT_TYPE_LABELS}>
                  <SelectTrigger aria-labelledby="content-type" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(CONTENT_TYPE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label} <span className="text-muted-foreground">· {TYPE_HINTS[value]}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label id="content-page">Shows on</Label>
                <Select value={page} onValueChange={(v) => v && setPage(v)} items={PAGE_LABELS}>
                  <SelectTrigger aria-labelledby="content-page" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CONTENT_PAGES.map((p) => (
                      <SelectItem key={p} value={p}>
                        {PAGE_LABELS[p]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="cb-title">Title</Label>
              <Input id="cb-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
            </div>

            <div className="space-y-2">
              <Label htmlFor="cb-subtitle">{announcement ? "More detail (after a dash)" : "Subtitle"}</Label>
              <Input id="cb-subtitle" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
            </div>

            {!announcement && <ImageField label="Photo (4:3)" value={image} onChange={setImage} />}

            <div className={announcement ? "space-y-2" : "grid grid-cols-2 gap-4"}>
              <div className="space-y-2">
                <Label htmlFor="cb-link">Link</Label>
                <Input id="cb-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="/shop?category=…" />
              </div>
              {!announcement && (
                <div className="space-y-2">
                  <Label htmlFor="cb-cta">Button label</Label>
                  <Input id="cb-cta" value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} placeholder="Take a look" disabled={!link} />
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="cb-start">Show from</Label>
                <Input id="cb-start" type="datetime-local" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="cb-end">Until</Label>
                <Input id="cb-end" type="datetime-local" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-2 items-end gap-4">
              <div className="space-y-2">
                <Label htmlFor="cb-sort">Order (lower shows first)</Label>
                <Input id="cb-sort" type="number" value={sortOrder} onChange={(e) => setSortOrder(Number(e.target.value))} />
              </div>
              <label className="flex min-h-8 items-center gap-2 text-sm font-medium">
                <Checkbox checked={isActive} onCheckedChange={(v) => setIsActive(v === true)} />
                Active
              </label>
            </div>
          </div>

          {/* Live preview */}
          <div className="space-y-3 md:sticky md:top-0 md:self-start">
            <p className="text-sm font-medium">Preview</p>
            {where ? (
              <>
                <ScaledPreview width={announcement ? 760 : 1000}>
                  {page === "global" ? (
                    <div className="bg-pn-forest-pine text-pn-neutral-0">
                      <div className="pn-container flex min-h-9 items-center justify-center py-1.5 text-xs font-medium tracking-wide">
                        {view.subtitle ? `${view.title} — ${view.subtitle}` : view.title}
                      </div>
                    </div>
                  ) : announcement ? (
                    <Announcement block={view} />
                  ) : (
                    <Band block={view} />
                  )}
                </ScaledPreview>
                <p className="text-sm text-muted-foreground">{where}</p>
              </>
            ) : (
              <p className="rounded-lg bg-pn-gold-100 px-3 py-2 text-sm">
                Only announcements show on every page. Pick Home or Shop for a {CONTENT_TYPE_LABELS[type]?.toLowerCase()}, or change the type to Announcement.
              </p>
            )}
            {notLive && <p className="rounded-lg bg-muted px-3 py-2 text-sm">{notLive}</p>}
          </div>

          {error && (
            <p role="alert" className="text-sm font-medium text-destructive md:col-span-2">
              {error}
            </p>
          )}
          <DialogFooter className="md:col-span-2">
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving…" : isEdit ? "Save changes" : "Create block"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
