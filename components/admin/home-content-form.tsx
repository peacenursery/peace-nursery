"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ExternalLink, Monitor, Smartphone } from "lucide-react"
import { toast } from "sonner"
import { saveHomeContent, saveHomeDraft } from "@/lib/actions/home-content"
import {
  HOME_DEFAULTS,
  HOME_SECTION_LABELS,
  type HomeContent,
  type HomeSection,
} from "@/lib/home-content"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Spinner } from "@/components/ui/spinner"
import { ImageField } from "@/components/admin/image-field"

type Section = Exclude<keyof HomeContent, "order" | "hidden">

/** The desktop preview is drawn at this width, then scaled to fit. */
const DESKTOP_WIDTH = 1280
const MOBILE_WIDTH = 390
/** How long typing pauses before the preview catches up. */
const PREVIEW_DELAY_MS = 600

/**
 * Injected into the preview frame: what's clickable, and what's open. A
 * stylesheet rather than attributes on the sections, so React's hydration
 * of the preview page never finds markup it didn't render.
 */
const frameCss = (open: HomeSection | null) => `
  [data-home-section] { cursor: pointer; }
  [data-home-section]:hover { outline: 2px dashed var(--pn-green-700); outline-offset: -4px; }
  ${open ? `[data-home-section="${open}"] { outline: 2px solid var(--pn-green-700); outline-offset: -4px; }` : ""}
`

/**
 * The home page editor, laid out like a site customizer: the sections on the
 * left (open one to edit its copy), the real home page on the right showing
 * the unsaved copy as you type. Clicking a part of the preview opens it.
 */
export function HomeContentForm({ initial }: { initial: HomeContent }) {
  const router = useRouter()
  const [content, setContent] = useState(initial)
  const [open, setOpen] = useState<HomeSection | null>(null)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [syncing, setSyncing] = useState(false)
  // 0 shows the live page; each draft saved bumps it and reloads the frame.
  const [version, setVersion] = useState(0)
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop")
  const [box, setBox] = useState({ width: 0, height: 0 })
  const start = useRef(initial)
  const stage = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const frameScroll = useRef(0)

  function patch<S extends Section>(section: S, value: Partial<HomeContent[S]>) {
    setContent((c) => ({ ...c, [section]: { ...c[section], ...value } }))
  }

  function patchItem<S extends Section, K extends keyof HomeContent[S]>(
    section: S,
    key: K,
    index: number,
    value: Record<string, string>
  ) {
    setContent((c) => {
      const list = [...(c[section][key] as unknown as Record<string, string>[])]
      list[index] = { ...list[index], ...value }
      return { ...c, [section]: { ...c[section], [key]: list } }
    })
  }

  function move(index: number, delta: number) {
    setContent((c) => {
      const order = [...c.order]
      const [item] = order.splice(index, 1)
      order.splice(index + delta, 0, item)
      return { ...c, order }
    })
  }

  function toggle(section: HomeSection, visible: boolean) {
    setContent((c) => ({
      ...c,
      hidden: visible ? c.hidden.filter((s) => s !== section) : [...c.hidden, section],
    }))
  }

  async function save() {
    setSaving(true)
    const result = await saveHomeContent(content)
    setSaving(false)
    if (result.success) {
      setDirty(false)
      toast.success("Home page saved")
      router.refresh()
    } else {
      toast.error(result.error ?? "Could not save")
    }
  }

  // Every edit, once typing pauses: store the draft, reload the preview.
  useEffect(() => {
    if (content === start.current) return
    setDirty(true)
    const timer = setTimeout(async () => {
      setSyncing(true)
      const result = await saveHomeDraft(content)
      setSyncing(false)
      if (result.success) setVersion((v) => v + 1)
      else toast.error(result.error ?? "The preview couldn't update")
    }, PREVIEW_DELAY_MS)
    return () => clearTimeout(timer)
  }, [content])

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  // The stage's size, to scale the desktop preview into it.
  useEffect(() => {
    const el = stage.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) =>
      setBox({ width: entry.contentRect.width, height: entry.contentRect.height })
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Outline the open section in the preview and bring it into view.
  useEffect(() => mark(open, true), [open])

  function mark(section: HomeSection | null, scroll: boolean) {
    const win = frame.current?.contentWindow
    const doc = frame.current?.contentDocument
    if (!win || !doc) return
    let style = doc.getElementById("pn-editor-css")
    if (!style) {
      style = doc.createElement("style")
      style.id = "pn-editor-css"
      doc.head.append(style)
    }
    style.textContent = frameCss(section)
    const el = section && doc.querySelector(`[data-home-section="${section}"]`)
    if (!el || !scroll) return
    // Scroll the frame only (scrollIntoView would move the admin page too),
    // and clear the storefront's sticky header.
    const header = doc.querySelector("header")?.getBoundingClientRect().bottom ?? 0
    win.scrollTo({ top: el.getBoundingClientRect().top + win.scrollY - header, behavior: "smooth" })
  }

  /** Each (re)load: keep the scroll spot, make sections clickable, stop links. */
  function wireFrame() {
    const win = frame.current?.contentWindow
    const doc = frame.current?.contentDocument
    if (!win || !doc) return
    win.scrollTo(0, frameScroll.current)
    win.addEventListener("scroll", () => (frameScroll.current = win.scrollY), { passive: true })
    doc.addEventListener(
      "click",
      (e) => {
        // A preview: nothing in it navigates, adds to cart or submits.
        e.preventDefault()
        e.stopPropagation()
        const key = (e.target as Element).closest?.("[data-home-section]")?.getAttribute("data-home-section")
        if (key) setOpen(key as HomeSection)
      },
      true
    )
    mark(open, false)
  }

  const width = device === "desktop" ? DESKTOP_WIDTH : MOBILE_WIDTH
  const scale = box.width ? Math.min(1, box.width / width) : 1
  const { hero, categories, vibes, collections, beginners, story, quiz, care, sizes, trust, reviews, gallery } = content

  const editors: Record<HomeSection, { note?: string; body: React.ReactNode }> = {
    hero: {
      body: (
        <>
          <Field label="Headline (put *stars* around the words to set in green)" value={hero.headline} onChange={(headline) => patch("hero", { headline })} />
          <Field multiline label="Intro" value={hero.lede} onChange={(lede) => patch("hero", { lede })} />
          <Field label="Location tag" value={hero.badge} onChange={(badge) => patch("hero", { badge })} />
          <Field label="Words around the turning seal" value={hero.seal} onChange={(seal) => patch("hero", { seal })} />
          <Group title="Plants on the bench (transparent PNG cut-outs, uploaded to the CDN)">
            <ImageField label="Main plant in a pot (tall, about 2:3)" value={hero.plants.main} onChange={(main) => patch("hero", { plants: { ...hero.plants, main } })} />
            <ImageField label="Hanging plant (tall, about 3:5)" value={hero.plants.hanging} onChange={(hanging) => patch("hero", { plants: { ...hero.plants, hanging } })} />
            <ImageField label="Second, smaller pot (tall, about 1:2)" value={hero.plants.side} onChange={(side) => patch("hero", { plants: { ...hero.plants, side } })} />
          </Group>
          <Group title="Buttons">
            <Field label="Main button label" value={hero.primaryLabel} onChange={(primaryLabel) => patch("hero", { primaryLabel })} />
            <Field label="Main button link" value={hero.primaryHref} onChange={(primaryHref) => patch("hero", { primaryHref })} />
            <Field label="Second link label" value={hero.secondaryLabel} onChange={(secondaryLabel) => patch("hero", { secondaryLabel })} />
            <Field label="Second link" value={hero.secondaryHref} onChange={(secondaryHref) => patch("hero", { secondaryHref })} />
          </Group>
          <Group title="Promise">
            <Field label="Value" value={hero.promiseValue} onChange={(promiseValue) => patch("hero", { promiseValue })} />
            <Field label="Label" value={hero.promiseLabel} onChange={(promiseLabel) => patch("hero", { promiseLabel })} />
          </Group>
        </>
      ),
    },
    categories: {
      body: <Field label="Title" value={categories.title} onChange={(title) => patch("categories", { title })} />,
    },
    vibes: {
      note: "Leave a tile's title empty to hide it. The first tile is the large one.",
      body: (
        <>
          <Field label="Title" value={vibes.title} onChange={(title) => patch("vibes", { title })} />
          <Field label="Description" value={vibes.description} onChange={(description) => patch("vibes", { description })} />
          {vibes.tiles.map((tile, i) => (
            <Group key={i} title={`Tile ${i + 1}`}>
              <Field label="Title" value={tile.title} onChange={(title) => patchItem("vibes", "tiles", i, { title })} />
              <Field label="Link" value={tile.href} onChange={(href) => patchItem("vibes", "tiles", i, { href })} />
              <ImageField label="Image" value={tile.image} onChange={(image) => patchItem("vibes", "tiles", i, { image })} />
            </Group>
          ))}
        </>
      ),
    },
    collections: {
      note: "Tiles come from collections that hold products.",
      body: (
        <>
          <Field label="Title" value={collections.title} onChange={(title) => patch("collections", { title })} />
          <Field label="Link label" value={collections.actionLabel} onChange={(actionLabel) => patch("collections", { actionLabel })} />
        </>
      ),
    },
    beginners: {
      note: "Shows four products from the collection slug below.",
      body: (
        <>
          <Field label="Title" value={beginners.title} onChange={(title) => patch("beginners", { title })} />
          <Field label="Description" value={beginners.description} onChange={(description) => patch("beginners", { description })} />
          <Field label="Collection slug" value={beginners.collection} onChange={(collection) => patch("beginners", { collection })} />
          <Field label="Link label" value={beginners.actionLabel} onChange={(actionLabel) => patch("beginners", { actionLabel })} />
        </>
      ),
    },
    story: {
      body: (
        <>
          <Field label="Headline" value={story.headlineLead} onChange={(headlineLead) => patch("story", { headlineLead })} />
          <Field label="Headline (italic end)" value={story.headlineEmphasis} onChange={(headlineEmphasis) => patch("story", { headlineEmphasis })} />
          <Field multiline label="Body (blank line between paragraphs)" value={story.body} onChange={(body) => patch("story", { body })} />
          <Field label="Button label" value={story.ctaLabel} onChange={(ctaLabel) => patch("story", { ctaLabel })} />
          <Group title="Founder">
            <Field label="Name" value={story.name} onChange={(name) => patch("story", { name })} />
            <Field label="Role" value={story.role} onChange={(role) => patch("story", { role })} />
            <ImageField label="Portrait (4:5)" value={story.portrait} onChange={(portrait) => patch("story", { portrait })} />
          </Group>
          {story.stats.map((stat, i) => (
            <Group key={i} title={`Stat ${i + 1}`}>
              <Field label="Value" value={stat.value} onChange={(value) => patchItem("story", "stats", i, { value })} />
              <Field label="Label" value={stat.label} onChange={(label) => patchItem("story", "stats", i, { label })} />
            </Group>
          ))}
        </>
      ),
    },
    quiz: {
      body: (
        <>
          <Field label="Title" value={quiz.title} onChange={(title) => patch("quiz", { title })} />
          <Field multiline label="Body" value={quiz.body} onChange={(body) => patch("quiz", { body })} />
          <Field label="Button label" value={quiz.ctaLabel} onChange={(ctaLabel) => patch("quiz", { ctaLabel })} />
          <ImageField label="Image (4:3)" value={quiz.image} onChange={(image) => patch("quiz", { image })} />
        </>
      ),
    },
    care: {
      body: (
        <>
          <Field label="Title" value={care.title} onChange={(title) => patch("care", { title })} />
          <Field label="Description" value={care.description} onChange={(description) => patch("care", { description })} />
          <Field label="Link label" value={care.actionLabel} onChange={(actionLabel) => patch("care", { actionLabel })} />
          <Field label="Link" value={care.actionHref} onChange={(actionHref) => patch("care", { actionHref })} />
          {care.pillars.map((pillar, i) => (
            <Group key={i} title={`Card ${i + 1}`}>
              <Field label="Title" value={pillar.title} onChange={(title) => patchItem("care", "pillars", i, { title })} />
              <Field multiline label="Body" value={pillar.body} onChange={(body) => patchItem("care", "pillars", i, { body })} />
            </Group>
          ))}
        </>
      ),
    },
    reviews: {
      note: "Shows up to three approved reviews of four stars or more that have written comments. Hidden until one exists.",
      body: (
        <>
          <Field label="Title (put *stars* around green words)" value={reviews.title} onChange={(title) => patch("reviews", { title })} />
          <Field label="Description" value={reviews.description} onChange={(description) => patch("reviews", { description })} />
        </>
      ),
    },
    gallery: {
      note: "Shows the first photo of the newest products that have one. Hidden with fewer than three.",
      body: (
        <>
          <Field label="Title (put *stars* around green words)" value={gallery.title} onChange={(title) => patch("gallery", { title })} />
          <Field label="Description" value={gallery.description} onChange={(description) => patch("gallery", { description })} />
          <Field label="Link label" value={gallery.actionLabel} onChange={(actionLabel) => patch("gallery", { actionLabel })} />
        </>
      ),
    },
    sizes: {
      body: (
        <>
          <Field label="Title" value={sizes.title} onChange={(title) => patch("sizes", { title })} />
          <Field label="Intro" value={sizes.lede} onChange={(lede) => patch("sizes", { lede })} />
          {sizes.items.map((size, i) => (
            <Group key={i} title={`Size ${i + 1}`}>
              <Field label="Name" value={size.name} onChange={(name) => patchItem("sizes", "items", i, { name })} />
              <Field label="Range" value={size.range} onChange={(range) => patchItem("sizes", "items", i, { range })} />
              <Field label="Summary" value={size.summary} onChange={(summary) => patchItem("sizes", "items", i, { summary })} />
              <Field multiline label="Detail" value={size.detail} onChange={(detail) => patchItem("sizes", "items", i, { detail })} />
            </Group>
          ))}
        </>
      ),
    },
    trust: {
      body: (
        <>
          <Field label="Title" value={trust.title} onChange={(title) => patch("trust", { title })} />
          {trust.items.map((item, i) => (
            <Group key={i} title={`Card ${i + 1}`}>
              <Field label="Title" value={item.title} onChange={(title) => patchItem("trust", "items", i, { title })} />
              <Field multiline label="Body" value={item.body} onChange={(body) => patchItem("trust", "items", i, { body })} />
            </Group>
          ))}
        </>
      ),
    },
  }

  return (
    <div className="grid h-[calc(100dvh-14rem)] min-h-[560px] gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
      {/* Editing column */}
      <aside className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card">
        <div className="min-h-0 flex-1 overflow-y-auto">
          {open ? (
            <>
              <div className="sticky top-0 z-10 flex items-center gap-1 border-b border-border bg-card px-2 py-2">
                <Button variant="ghost" size="icon" onClick={() => setOpen(null)} aria-label="All sections">
                  <ChevronLeft className="size-4" />
                </Button>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Editing</p>
                  <p className="truncate text-sm font-medium">{HOME_SECTION_LABELS[open]}</p>
                </div>
              </div>
              <div className="space-y-4 p-4">
                {content.hidden.includes(open) && (
                  <p className="rounded-lg bg-pn-gold-100 px-3 py-2 text-sm">
                    This section is hidden. Turn it on in the section list to show it.
                  </p>
                )}
                {editors[open].note && <p className="text-sm text-muted-foreground">{editors[open].note}</p>}
                {editors[open].body}
              </div>
            </>
          ) : (
            <>
              <p className="border-b border-border px-4 py-3 text-sm text-muted-foreground">
                Open a section to edit it, or click it in the preview. Switch a section off to hide it; the arrows reorder.
              </p>
              <ol className="divide-y divide-border">
                {content.order.map((section, i) => {
                  const hidden = content.hidden.includes(section)
                  return (
                    <li key={section} className="flex items-center gap-1 pr-2">
                      <button
                        type="button"
                        onClick={() => setOpen(section)}
                        className="flex min-h-12 min-w-0 flex-1 items-center gap-3 px-4 text-left text-sm hover:bg-muted/60"
                      >
                        <span className="w-5 shrink-0 tabular-nums text-muted-foreground">{i + 1}</span>
                        <span className={cn("flex-1 truncate font-medium", hidden && "text-muted-foreground line-through")}>
                          {HOME_SECTION_LABELS[section]}
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      </button>
                      <Switch
                        checked={!hidden}
                        onCheckedChange={(v) => toggle(section, v)}
                        aria-label={`Show ${HOME_SECTION_LABELS[section]}`}
                      />
                      <Button variant="ghost" size="icon" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${HOME_SECTION_LABELS[section]} up`}>
                        <ArrowUp className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={i === content.order.length - 1}
                        onClick={() => move(i, 1)}
                        aria-label={`Move ${HOME_SECTION_LABELS[section]} down`}
                      >
                        <ArrowDown className="size-4" />
                      </Button>
                    </li>
                  )
                })}
              </ol>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 border-t border-border p-3">
          <ConfirmDialog
            trigger={<Button variant="outline">Reset</Button>}
            title="Go back to the original home page?"
            confirm="Reset every field"
            onConfirm={async () => setContent(HOME_DEFAULTS)}
          >
            Every field here goes back to its first text and pictures. Visitors see no change until you press Save and publish.
          </ConfirmDialog>
          <Button className="flex-1" onClick={save} disabled={saving}>
            {saving && <Spinner />}
            {dirty ? "Save and publish" : "Saved"}
          </Button>
        </div>
      </aside>

      {/* Live preview */}
      <section className="hidden min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-muted lg:flex">
        <div className="flex items-center gap-2 border-b border-border bg-card px-3 py-2 text-sm">
          <span className={cn("size-2 rounded-full", dirty ? "bg-pn-warning" : "bg-pn-green-700")} aria-hidden />
          <span className="text-muted-foreground">
            {dirty ? "Preview of unsaved changes. Visitors still see the saved page." : "The home page as visitors see it."}
          </span>
          {syncing && <Spinner className="size-3.5" />}
          <div className="ml-auto flex items-center gap-1">
            <Button variant={device === "desktop" ? "secondary" : "ghost"} size="icon" aria-pressed={device === "desktop"} aria-label="Desktop preview" onClick={() => setDevice("desktop")}>
              <Monitor className="size-4" />
            </Button>
            <Button variant={device === "mobile" ? "secondary" : "ghost"} size="icon" aria-pressed={device === "mobile"} aria-label="Phone preview" onClick={() => setDevice("mobile")}>
              <Smartphone className="size-4" />
            </Button>
            <Button variant="ghost" size="icon" asChild>
              <a href="/" target="_blank" rel="noreferrer" aria-label="Open the home page in a new tab">
                <ExternalLink className="size-4" />
              </a>
            </Button>
          </div>
        </div>
        <div ref={stage} className="relative min-h-0 flex-1 overflow-hidden">
          {box.width > 0 && (
            <iframe
              ref={frame}
              title="Home page preview"
              src={version ? `/?preview=1&v=${version}` : "/"}
              onLoad={wireFrame}
              className={cn("absolute top-0 origin-top-left bg-background", device === "mobile" && "shadow-lg")}
              style={{
                width,
                height: box.height / scale,
                transform: `scale(${scale})`,
                left: Math.max(0, (box.width - width * scale) / 2),
              }}
            />
          )}
        </div>
      </section>
    </div>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4 rounded-lg border border-border p-3">
      <legend className="px-1 text-xs font-medium text-muted-foreground">{title}</legend>
      {children}
    </fieldset>
  )
}

function Field({
  label,
  value,
  onChange,
  multiline,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  multiline?: boolean
}) {
  return (
    <Label className="block leading-normal">
      <span className="block pb-2">{label}</span>
      {multiline ? (
        <Textarea rows={4} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </Label>
  )
}
