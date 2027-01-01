"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ExternalLink, Monitor, Smartphone } from "lucide-react"
import { toast } from "sonner"
import { saveHomeContent, saveHomeDraft } from "@/lib/actions/home-content"
import {
  HOME_DEFAULTS,
  HOME_SECTION_LABELS,
  SITE_PARTS,
  type HomeContent,
  type HomeSection,
  type SitePart,
} from "@/lib/home-content"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { UnsavedGuard } from "@/components/shared/unsaved-guard"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Spinner } from "@/components/ui/spinner"
import { ImageField } from "@/components/admin/image-field"

type Section = Exclude<keyof HomeContent, "order" | "hidden">
const LABELS: Record<Section, string> = { ...HOME_SECTION_LABELS, ...SITE_PARTS }

/** Suggestions while typing: the shop's own pages, collections and products. */
export type HomeEditorOptions = Record<"links" | "collections" | "products", Array<{ value: string; label: string }>>

/** A list with empty rows up to `n`, so there's always somewhere to add one. */
const pad = <T,>(list: T[], n: number, empty: T): T[] => [...list, ...Array.from({ length: Math.max(0, n - list.length) }, () => empty)]

type FooterColumn = HomeContent["footer"]["columns"][number]
const EMPTY_PHOTO = { image: "", caption: "", href: "" }
const EMPTY_LINK = { label: "", href: "" }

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
const frameCss = (open: Section | null) => `
  [data-home-section] { cursor: pointer; }
  [data-home-section]:hover { outline: 2px dashed var(--pn-green-700); outline-offset: -4px; }
  ${open ? `[data-home-section="${open === "contact" ? "footer" : open}"] { outline: 2px solid var(--pn-green-700); outline-offset: -4px; }` : ""}
`

/**
 * The home page editor, laid out like a site customizer: the sections on the
 * left (open one to edit its copy), the real home page on the right showing
 * the unsaved copy as you type. Clicking a part of the preview opens it.
 */
export function HomeContentForm({ initial, options }: { initial: HomeContent; options: HomeEditorOptions }) {
  const router = useRouter()
  const [content, setContent] = useState(initial)
  const [open, setOpen] = useState<Section | null>(null)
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

  /** A padded row: `index` may be one past the end. */
  function patchPhoto(index: number, value: Partial<HomeContent["gallery"]["photos"][number]>) {
    const photos = pad(content.gallery.photos, index + 1, EMPTY_PHOTO).map((p, i) => (i === index ? { ...p, ...value } : p))
    patch("gallery", { photos })
  }

  function patchColumn(index: number, value: Partial<FooterColumn>) {
    patch("footer", { columns: content.footer.columns.map((c, i) => (i === index ? { ...c, ...value } : c)) })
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

  function mark(section: Section | null, scroll: boolean) {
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
    const el = section && doc.querySelector(`[data-home-section="${section === "contact" ? "footer" : section}"]`)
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
        if (key) setOpen(key as Section)
      },
      true
    )
    // Opened while the frame was still loading: go there now.
    mark(open, frameScroll.current === 0)
  }

  const width = device === "desktop" ? DESKTOP_WIDTH : MOBILE_WIDTH
  const scale = box.width ? Math.min(1, box.width / width) : 1
  const { hero, categories, vibes, collections, beginners, near, story, quiz, care, sizes, trust, reviews, gallery, contact, footer, seo } = content

  const editors: Record<Section, { note?: string; body: React.ReactNode }> = {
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
            <Field list="links" label="Main button link" value={hero.primaryHref} onChange={(primaryHref) => patch("hero", { primaryHref })} />
            <Field label="Second link label" value={hero.secondaryLabel} onChange={(secondaryLabel) => patch("hero", { secondaryLabel })} />
            <Field list="links" label="Second link" value={hero.secondaryHref} onChange={(secondaryHref) => patch("hero", { secondaryHref })} />
          </Group>
          <Group title="Promise">
            <Field label="Value" value={hero.promiseValue} onChange={(promiseValue) => patch("hero", { promiseValue })} />
            <Field label="Label" value={hero.promiseLabel} onChange={(promiseLabel) => patch("hero", { promiseLabel })} />
          </Group>
          <Group title="Before someone sets a pincode">
            <Field label="Delivery value" value={hero.courierValue} onChange={(courierValue) => patch("hero", { courierValue })} />
            <Field label="Delivery label" value={hero.courierLabel} onChange={(courierLabel) => patch("hero", { courierLabel })} />
            <Field label="Pincode button" value={hero.pincodePrompt} onChange={(pincodePrompt) => patch("hero", { pincodePrompt })} />
          </Group>
          <Group title="Words under the numbers (we count the numbers; leave empty to hide one)">
            <Field label="Products" value={hero.statProducts} onChange={(statProducts) => patch("hero", { statProducts })} />
            <Field label="Nurseries" value={hero.statNurseries} onChange={(statNurseries) => patch("hero", { statNurseries })} />
            <Field label="Cities" value={hero.statCities} onChange={(statCities) => patch("hero", { statCities })} />
          </Group>
          <Field list="products" label="Product on the card (empty picks a featured one)" value={hero.spotlight} onChange={(spotlight) => patch("hero", { spotlight })} />
        </>
      ),
    },
    categories: {
      note: "A category with no products in it stays hidden. Leave a label empty to drop that one. An image replaces the drawing.",
      body: (
        <>
          <Field label="Title" value={categories.title} onChange={(title) => patch("categories", { title })} />
          {categories.tiles.map((tile, i) => (
            <Group key={i} title={`Category ${i + 1}`}>
              <Field label="Label" value={tile.label} onChange={(label) => patchItem("categories", "tiles", i, { label })} />
              <Field list="links" label="Link" value={tile.href} onChange={(href) => patchItem("categories", "tiles", i, { href })} />
              <ImageField label="Image (square)" value={tile.image} onChange={(image) => patchItem("categories", "tiles", i, { image })} />
            </Group>
          ))}
        </>
      ),
    },
    vibes: {
      note: "Leave a tile's title empty to hide it. The first tile is the large one.",
      body: (
        <>
          <Field label="Title" value={vibes.title} onChange={(title) => patch("vibes", { title })} />
          <Field label="Description" value={vibes.description} onChange={(description) => patch("vibes", { description })} />
          <Field label="Link label" value={vibes.actionLabel} onChange={(actionLabel) => patch("vibes", { actionLabel })} />
          <Field label="Word on each tile" value={vibes.tileLabel} onChange={(tileLabel) => patch("vibes", { tileLabel })} />
          {vibes.tiles.map((tile, i) => (
            <Group key={i} title={`Tile ${i + 1}`}>
              <Field label="Title" value={tile.title} onChange={(title) => patchItem("vibes", "tiles", i, { title })} />
              <Field list="links" label="Link" value={tile.href} onChange={(href) => patchItem("vibes", "tiles", i, { href })} />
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
      note: "Shows four products from the collection you pick.",
      body: (
        <>
          <Field label="Title" value={beginners.title} onChange={(title) => patch("beginners", { title })} />
          <Field label="Description" value={beginners.description} onChange={(description) => patch("beginners", { description })} />
          <Field list="collections" label="Collection" value={beginners.collection} onChange={(collection) => patch("beginners", { collection })} />
          <Field label="Link label" value={beginners.actionLabel} onChange={(actionLabel) => patch("beginners", { actionLabel })} />
        </>
      ),
    },
    near: {
      note: "Shows once someone sets their pincode. The products are what the nurseries near them have.",
      body: (
        <>
          <Field label="Title (put *stars* around green words)" value={near.title} onChange={(title) => patch("near", { title })} />
          <Field multiline label="With a nursery nearby ({nurseries} turns into their names)" value={near.localDescription} onChange={(localDescription) => patch("near", { localDescription })} />
          <Field multiline label="With none nearby" value={near.description} onChange={(description) => patch("near", { description })} />
          <Field label="Link label" value={near.actionLabel} onChange={(actionLabel) => patch("near", { actionLabel })} />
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
          <Field list="links" label="Button link" value={story.ctaHref} onChange={(ctaHref) => patch("story", { ctaHref })} />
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
          <Field list="links" label="Button link" value={quiz.ctaHref} onChange={(ctaHref) => patch("quiz", { ctaHref })} />
          <Group title="Little answers over the drawing (gone once there's an image)">
            {pad(quiz.answers, 3, "").map((answer, i) => (
              <Field key={i} label={`Answer ${i + 1}`} value={answer} onChange={(v) => patch("quiz", { answers: pad(quiz.answers, 3, "").map((a, n) => (n === i ? v : a)) })} />
            ))}
          </Group>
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
          <Field list="links" label="Link" value={care.actionHref} onChange={(actionHref) => patch("care", { actionHref })} />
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
      note: "Add your own photos below. With none, it shows the newest products' photos, and hides with fewer than three of those.",
      body: (
        <>
          <Field label="Title (put *stars* around green words)" value={gallery.title} onChange={(title) => patch("gallery", { title })} />
          <Field label="Description" value={gallery.description} onChange={(description) => patch("gallery", { description })} />
          <Field label="Link label" value={gallery.actionLabel} onChange={(actionLabel) => patch("gallery", { actionLabel })} />
          {pad(gallery.photos, 6, EMPTY_PHOTO).map((photo, i) => (
            <Group key={i} title={`Photo ${i + 1}`}>
              <ImageField label="Photo (tall, 3:4)" value={photo.image} onChange={(image) => patchPhoto(i, { image })} />
              {photo.image && (
                <>
                  <Field label="What it shows" value={photo.caption} onChange={(caption) => patchPhoto(i, { caption })} />
                  <Field list="links" label="Opens" value={photo.href} onChange={(href) => patchPhoto(i, { href })} />
                </>
              )}
            </Group>
          ))}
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
    contact: {
      note: "Used in the footer, the contact page, the privacy page and every email we send. Customers' replies and contact form messages go to this email, so make sure it's an inbox you read.",
      body: (
        <>
          <Field type="tel" label="Phone" value={contact.phone} onChange={(phone) => patch("contact", { phone })} />
          <Field type="email" label="Email" value={contact.email} onChange={(email) => patch("contact", { email })} />
          <Field multiline label="Address" value={contact.address} onChange={(address) => patch("contact", { address })} />
        </>
      ),
    },
    footer: {
      note: "Shows on every page of the shop. Leave a link's label empty to drop it.",
      body: (
        <>
          <Field label="Line at the very top, on computers (shows once you publish)" value={footer.topLine} onChange={(topLine) => patch("footer", { topLine })} />
          <Field label="Big line" value={footer.tagline} onChange={(tagline) => patch("footer", { tagline })} />
          <Field multiline label="About us" value={footer.blurb} onChange={(blurb) => patch("footer", { blurb })} />
          <Field label="Small line at the end" value={footer.note} onChange={(note) => patch("footer", { note })} />
          {footer.columns.map((column, i) => (
            <Group key={i} title={`Links ${i + 1}`}>
              <Field label="Heading" value={column.heading} onChange={(heading) => patchColumn(i, { heading })} />
              {pad(column.links, Math.min(8, column.links.length + 1), EMPTY_LINK).map((link, n, all) => {
                const set = (value: Partial<typeof link>) =>
                  patchColumn(i, { links: all.map((l, x) => (x === n ? { ...l, ...value } : l)).filter((l) => l.label || l.href) })
                return (
                  <div key={n} className="grid grid-cols-2 gap-2">
                    <Field label={n === 0 ? "Label" : ""} name={`Link ${n + 1} label`} value={link.label} onChange={(label) => set({ label })} />
                    <Field list="links" label={n === 0 ? "Link" : ""} name={`Link ${n + 1}`} value={link.href} onChange={(href) => set({ href })} />
                  </div>
                )
              })}
            </Group>
          ))}
        </>
      ),
    },
    seo: {
      note: "What Google lists for the home page, and what shows when someone shares its link on WhatsApp. Google can take a few days to pick up a change.",
      body: (
        <>
          <Field label="Title (about 60 letters)" value={seo.title} onChange={(title) => patch("seo", { title })} />
          <Field multiline label="Description (about 150 letters)" value={seo.description} onChange={(description) => patch("seo", { description })} />
          <ImageField label="Picture for shared links (1200 × 630)" value={seo.image} onChange={(image) => patch("seo", { image })} />
        </>
      ),
    },
  }

  return (
    <div className="grid h-[calc(100dvh-14rem)] min-h-[560px] gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <UnsavedGuard dirty={dirty} />
      {(Object.keys(options) as (keyof HomeEditorOptions)[]).map((key) => (
        <datalist key={key} id={`home-${key}`}>
          {options[key].map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </datalist>
      ))}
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
                  <p className="truncate text-sm font-medium">{LABELS[open]}</p>
                </div>
              </div>
              <div className="space-y-4 p-4">
                {content.hidden.includes(open as HomeSection) && (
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
              <h2 className="border-y border-border bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground">On every page</h2>
              <ul className="divide-y divide-border">
                {(Object.keys(SITE_PARTS) as SitePart[]).map((part) => (
                  <li key={part}>
                    <button type="button" onClick={() => setOpen(part)} className="flex min-h-12 w-full items-center gap-3 px-4 text-left text-sm hover:bg-muted/60">
                      <span className="flex-1 truncate font-medium">{SITE_PARTS[part]}</span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
              <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
                Offer banners are on the{" "}
                <Link href="/admin/content" className="font-medium text-pn-green-700 underline-offset-4 hover:underline">
                  content page
                </Link>
                .
              </p>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 border-t border-border p-3">
          <ConfirmDialog
            trigger={<Button variant="outline">Reset</Button>}
            title="Go back to the original home page?"
            confirm="Reset every field"
            onConfirm={async () => setContent((c) => ({ ...HOME_DEFAULTS, contact: c.contact }))}
          >
            Every field here goes back to its first text and pictures, except your phone, email and address. Visitors see no change until you press Save and publish.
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
              src={version ? `/?preview=1&v=${version}` : "/?preview=saved"}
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
  name,
  value,
  onChange,
  multiline,
  list,
  type,
}: {
  label: string
  /** For a field with no label of its own: a row under a labelled one. */
  name?: string
  value: string
  onChange: (value: string) => void
  multiline?: boolean
  /** Suggest from these while typing. */
  list?: keyof HomeEditorOptions
  type?: "tel" | "email"
}) {
  return (
    <Label className="block leading-normal">
      {label && <span className="block pb-2">{label}</span>}
      {multiline ? (
        <Textarea rows={4} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input type={type} list={list && `home-${list}`} aria-label={name} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </Label>
  )
}
