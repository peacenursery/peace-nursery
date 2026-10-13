"use client"

import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowDown, ArrowUp, Upload } from "lucide-react"
import { toast } from "sonner"
import { saveHomeContent } from "@/lib/actions/home-content"
import {
  HOME_DEFAULTS,
  HOME_SECTION_LABELS,
  type HomeContent,
  type HomeSection,
} from "@/lib/home-content"
import { MEDIA_FOLDERS } from "@/lib/constants"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Spinner } from "@/components/ui/spinner"
import { Panel } from "@/components/admin/page-header"

type Section = Exclude<keyof HomeContent, "order" | "hidden">

/**
 * One form for every word and image on the home page. Sections can be
 * reordered and hidden; each section's copy sits in its own panel.
 */
export function HomeContentForm({ initial }: { initial: HomeContent }) {
  const router = useRouter()
  const [content, setContent] = useState(initial)
  const [saving, setSaving] = useState(false)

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
      toast.success("Home page saved")
      router.refresh()
    } else {
      toast.error(result.error ?? "Could not save")
    }
  }

  const { hero, categories, vibes, collections, beginners, story, quiz, care, sizes, trust } = content

  return (
    <div className="space-y-6">
      <Panel title="Sections" description="Order and visibility on the home page.">
        <ol className="divide-y divide-border">
          {content.order.map((section, i) => (
            <li key={section} className="flex items-center gap-3 py-2">
              <span className="w-6 text-sm tabular-nums text-muted-foreground">{i + 1}</span>
              <span className="flex-1 text-sm font-medium">{HOME_SECTION_LABELS[section]}</span>
              <Switch
                checked={!content.hidden.includes(section)}
                onCheckedChange={(v) => toggle(section, v)}
                aria-label={`Show ${HOME_SECTION_LABELS[section]}`}
              />
              <Button variant="ghost" size="icon" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
                <ArrowUp className="size-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                disabled={i === content.order.length - 1}
                onClick={() => move(i, 1)}
                aria-label="Move down"
              >
                <ArrowDown className="size-4" />
              </Button>
            </li>
          ))}
        </ol>
      </Panel>

      <Panel title="Hero">
        <Grid>
          <Field label="Badge" value={hero.badge} onChange={(badge) => patch("hero", { badge })} />
          <Field label="Brand name" value={hero.brand} onChange={(brand) => patch("hero", { brand })} />
          <Field wide label="Headline" value={hero.headline} onChange={(headline) => patch("hero", { headline })} />
          <Field wide multiline label="Intro" value={hero.lede} onChange={(lede) => patch("hero", { lede })} />
          <ImageField wide label="Hero photo (4:5)" value={hero.image} onChange={(image) => patch("hero", { image })} />
          <Field label="Main button label" value={hero.primaryLabel} onChange={(primaryLabel) => patch("hero", { primaryLabel })} />
          <Field label="Main button link" value={hero.primaryHref} onChange={(primaryHref) => patch("hero", { primaryHref })} />
          <Field label="Second link label" value={hero.secondaryLabel} onChange={(secondaryLabel) => patch("hero", { secondaryLabel })} />
          <Field label="Second link" value={hero.secondaryHref} onChange={(secondaryHref) => patch("hero", { secondaryHref })} />
          <Field label="Promise (value)" value={hero.promiseValue} onChange={(promiseValue) => patch("hero", { promiseValue })} />
          <Field label="Promise (label)" value={hero.promiseLabel} onChange={(promiseLabel) => patch("hero", { promiseLabel })} />
        </Grid>
      </Panel>

      <Panel title="Category rail">
        <Field label="Title" value={categories.title} onChange={(title) => patch("categories", { title })} />
      </Panel>

      <Panel title="Shop by vibe" description="Leave a tile's title empty to hide it. The first tile is the large one.">
        <Grid>
          <Field label="Title" value={vibes.title} onChange={(title) => patch("vibes", { title })} />
          <Field label="Description" value={vibes.description} onChange={(description) => patch("vibes", { description })} />
        </Grid>
        {vibes.tiles.map((tile, i) => (
          <Group key={i} title={`Tile ${i + 1}`}>
            <Field label="Eyebrow" value={tile.eyebrow} onChange={(eyebrow) => patchItem("vibes", "tiles", i, { eyebrow })} />
            <Field label="Title" value={tile.title} onChange={(title) => patchItem("vibes", "tiles", i, { title })} />
            <Field label="Link" value={tile.href} onChange={(href) => patchItem("vibes", "tiles", i, { href })} />
            <ImageField label="Image" value={tile.image} onChange={(image) => patchItem("vibes", "tiles", i, { image })} />
          </Group>
        ))}
      </Panel>

      <Panel title="Curated collections" description="Tiles come from collections that hold products.">
        <Grid>
          <Field label="Title" value={collections.title} onChange={(title) => patch("collections", { title })} />
          <Field label="Link label" value={collections.actionLabel} onChange={(actionLabel) => patch("collections", { actionLabel })} />
        </Grid>
      </Panel>

      <Panel title="Beginner picks" description="Shows four products from the collection slug below.">
        <Grid>
          <Field label="Title" value={beginners.title} onChange={(title) => patch("beginners", { title })} />
          <Field label="Collection slug" value={beginners.collection} onChange={(collection) => patch("beginners", { collection })} />
          <Field wide label="Description" value={beginners.description} onChange={(description) => patch("beginners", { description })} />
          <Field label="Link label" value={beginners.actionLabel} onChange={(actionLabel) => patch("beginners", { actionLabel })} />
        </Grid>
      </Panel>

      <Panel title="Our story">
        <Grid>
          <Field label="Eyebrow" value={story.eyebrow} onChange={(eyebrow) => patch("story", { eyebrow })} />
          <Field label="Button label" value={story.ctaLabel} onChange={(ctaLabel) => patch("story", { ctaLabel })} />
          <Field label="Founder name" value={story.name} onChange={(name) => patch("story", { name })} />
          <Field label="Founder role" value={story.role} onChange={(role) => patch("story", { role })} />
          <ImageField wide label="Portrait (4:5)" value={story.portrait} onChange={(portrait) => patch("story", { portrait })} />
          <Field label="Headline" value={story.headlineLead} onChange={(headlineLead) => patch("story", { headlineLead })} />
          <Field label="Headline (italic end)" value={story.headlineEmphasis} onChange={(headlineEmphasis) => patch("story", { headlineEmphasis })} />
          <Field wide multiline label="Body (blank line between paragraphs)" value={story.body} onChange={(body) => patch("story", { body })} />
        </Grid>
        {story.stats.map((stat, i) => (
          <Group key={i} title={`Stat ${i + 1}`}>
            <Field label="Value" value={stat.value} onChange={(value) => patchItem("story", "stats", i, { value })} />
            <Field label="Label" value={stat.label} onChange={(label) => patchItem("story", "stats", i, { label })} />
          </Group>
        ))}
      </Panel>

      <Panel title="Plant match band">
        <Grid>
          <Field wide label="Title" value={quiz.title} onChange={(title) => patch("quiz", { title })} />
          <Field wide multiline label="Body" value={quiz.body} onChange={(body) => patch("quiz", { body })} />
          <Field label="Button label" value={quiz.ctaLabel} onChange={(ctaLabel) => patch("quiz", { ctaLabel })} />
          <ImageField label="Image (4:3)" value={quiz.image} onChange={(image) => patch("quiz", { image })} />
        </Grid>
      </Panel>

      <Panel title="Care guide">
        <Grid>
          <Field label="Eyebrow" value={care.eyebrow} onChange={(eyebrow) => patch("care", { eyebrow })} />
          <Field label="Title" value={care.title} onChange={(title) => patch("care", { title })} />
          <Field wide label="Description" value={care.description} onChange={(description) => patch("care", { description })} />
          <Field label="Link label" value={care.actionLabel} onChange={(actionLabel) => patch("care", { actionLabel })} />
          <Field label="Link" value={care.actionHref} onChange={(actionHref) => patch("care", { actionHref })} />
        </Grid>
        {care.pillars.map((pillar, i) => (
          <Group key={i} title={`Card ${i + 1}`}>
            <Field label="Title" value={pillar.title} onChange={(title) => patchItem("care", "pillars", i, { title })} />
            <Field wide multiline label="Body" value={pillar.body} onChange={(body) => patchItem("care", "pillars", i, { body })} />
          </Group>
        ))}
      </Panel>

      <Panel title="Pot size guide">
        <Grid>
          <Field label="Title" value={sizes.title} onChange={(title) => patch("sizes", { title })} />
          <Field label="Intro" value={sizes.lede} onChange={(lede) => patch("sizes", { lede })} />
        </Grid>
        {sizes.items.map((size, i) => (
          <Group key={i} title={`Size ${i + 1}`}>
            <Field label="Name" value={size.name} onChange={(name) => patchItem("sizes", "items", i, { name })} />
            <Field label="Range" value={size.range} onChange={(range) => patchItem("sizes", "items", i, { range })} />
            <Field wide label="Summary" value={size.summary} onChange={(summary) => patchItem("sizes", "items", i, { summary })} />
            <Field wide multiline label="Detail" value={size.detail} onChange={(detail) => patchItem("sizes", "items", i, { detail })} />
          </Group>
        ))}
      </Panel>

      <Panel title="After you order">
        <Field label="Title" value={trust.title} onChange={(title) => patch("trust", { title })} />
        {trust.items.map((item, i) => (
          <Group key={i} title={`Card ${i + 1}`}>
            <Field label="Title" value={item.title} onChange={(title) => patchItem("trust", "items", i, { title })} />
            <Field wide multiline label="Body" value={item.body} onChange={(body) => patchItem("trust", "items", i, { body })} />
          </Group>
        ))}
      </Panel>

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap justify-end gap-2 border-t border-border bg-background/95 px-4 py-3 backdrop-blur">
        <Button
          variant="outline"
          onClick={() => {
            if (confirm("Reset every field to the original copy? Nothing is saved until you press Save.")) {
              setContent(HOME_DEFAULTS)
            }
          }}
        >
          Reset to defaults
        </Button>
        <Button onClick={save} disabled={saving}>
          {saving && <Spinner />}
          Save home page
        </Button>
      </div>
    </div>
  )
}

function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2">{children}</div>
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="mt-4 rounded-lg border border-border p-4">
      <legend className="px-1 text-xs font-medium text-muted-foreground">{title}</legend>
      <Grid>{children}</Grid>
    </fieldset>
  )
}

function Field({
  label,
  value,
  onChange,
  multiline,
  wide,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  multiline?: boolean
  wide?: boolean
}) {
  return (
    <div className={wide ? "space-y-2 sm:col-span-2" : "space-y-2"}>
      <Label className="block leading-normal">
        <span className="block pb-2">{label}</span>
        {multiline ? (
          <Textarea rows={3} value={value} onChange={(e) => onChange(e.target.value)} />
        ) : (
          <Input value={value} onChange={(e) => onChange(e.target.value)} />
        )}
      </Label>
    </div>
  )
}

function ImageField({
  label,
  value,
  onChange,
  wide,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  wide?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)

  async function upload(file: File) {
    setUploading(true)
    try {
      const res = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: file.name,
          contentType: file.type,
          folder: MEDIA_FOLDERS.BANNERS,
          size: file.size,
        }),
      })
      if (!res.ok) throw new Error()
      const { uploadUrl, publicUrl } = await res.json()
      const put = await fetch(uploadUrl, { method: "PUT", body: file, headers: { "Content-Type": file.type } })
      if (!put.ok) throw new Error()
      onChange(publicUrl)
    } catch {
      toast.error("Upload failed")
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className={wide ? "space-y-2 sm:col-span-2" : "space-y-2"}>
      <Label className="block leading-normal">
        <span className="block pb-2">{label}</span>
        <div className="flex gap-2">
          {value && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="" className="size-9 shrink-0 rounded object-cover ring-1 ring-border" />
          )}
          <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder="https://… or upload" />
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={uploading}
            onClick={() => input.current?.click()}
            aria-label={`Upload ${label}`}
          >
            {uploading ? <Spinner /> : <Upload className="size-4" />}
          </Button>
        </div>
      </Label>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) upload(file)
          e.target.value = ""
        }}
      />
    </div>
  )
}
