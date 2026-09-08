"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  createCategory,
  deleteCategory,
  updateCategory,
} from "@/lib/actions/categories"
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
import { AlertTriangle, Pencil, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"

/**
 * A Select item needs a non-empty value, so "no parent" gets a sentinel
 * rather than "" — which base-ui treats as "nothing selected" and which made
 * the add form unable to express "top level" once a parent had been picked.
 */
const NO_PARENT = "__none__"

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

export function AddCategoryDialog({
  parentCategories,
}: {
  parentCategories: { id: string; name: string }[]
}) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [slug, setSlug] = useState("")
  const [parentId, setParentId] = useState<string>(NO_PARENT)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const router = useRouter()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name || !slug) return
    setIsSubmitting(true)
    try {
      await createCategory({
        name,
        slug,
        parentId: parentId === NO_PARENT ? undefined : parentId,
      })
      setOpen(false)
      setName("")
      setSlug("")
      setParentId(NO_PARENT)
      router.refresh()
      toast.success("Category created")
    } catch {
      toast.error("Failed to create category")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>
        <Plus data-icon="inline-start" />
        New category
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New category</DialogTitle>
          <DialogDescription>Create a new product category.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="cat-name">Name</Label>
            <Input
              id="cat-name"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setSlug(slugify(e.target.value))
              }}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cat-slug">Slug</Label>
            <Input
              id="cat-slug"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              required
            />
          </div>
          {parentCategories.length > 0 && (
            <div className="space-y-2">
              <Label id="cat-parent">Parent category</Label>
              <Select
                items={{
                  [NO_PARENT]: "None (top level)",
                  ...Object.fromEntries(
                    parentCategories.map((c) => [c.id, c.name])
                  ),
                }}
                value={parentId}
                onValueChange={(val) => setParentId(val ?? NO_PARENT)}
              >
                <SelectTrigger aria-labelledby="cat-parent">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {/* There was no "none" option at all, so once a parent was
                      chosen there was no way back to a top-level category. */}
                  <SelectItem value={NO_PARENT}>None (top level)</SelectItem>
                  {parentCategories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <DialogFooter>
            <Button type="submit" size="lg" disabled={isSubmitting}>
              {isSubmitting ? "Creating…" : "Create category"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * `updateCategory` existed with no caller: a category could be created and
 * deleted, never renamed, re-slugged, re-parented or hidden.
 *
 * Changing a slug changes a URL customers may have bookmarked, so the form
 * says so rather than letting it happen quietly.
 */
export function EditCategoryDialog({
  category,
  parentCategories,
}: {
  category: {
    id: string
    name: string
    slug: string
    parentId: string | null
    isActive: boolean
  }
  parentCategories: { id: string; name: string }[]
}) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(category.name)
  const [slug, setSlug] = useState(category.slug)
  const [parentId, setParentId] = useState(category.parentId ?? NO_PARENT)
  const [isActive, setIsActive] = useState(category.isActive)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const router = useRouter()

  const slugChanged = slug !== category.slug

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name || !slug) return
    setIsSubmitting(true)
    try {
      await updateCategory(category.id, {
        name,
        slug,
        parentId: parentId === NO_PARENT ? null : parentId,
        isActive,
      })
      setOpen(false)
      router.refresh()
      toast.success("Category updated")
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to update category"
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={<Button variant="ghost" size="icon" />}
        aria-label={`Edit ${category.name}`}
      >
        <Pencil className="size-4" aria-hidden />
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit {category.name}</DialogTitle>
          <DialogDescription>
            Hidden categories stay in the database but disappear from the
            shop&apos;s filters.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`cat-edit-name-${category.id}`}>Name</Label>
            <Input
              id={`cat-edit-name-${category.id}`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor={`cat-edit-slug-${category.id}`}>Slug</Label>
            <Input
              id={`cat-edit-slug-${category.id}`}
              value={slug}
              onChange={(e) => setSlug(slugify(e.target.value))}
              required
              aria-describedby={
                slugChanged ? `cat-edit-slug-warn-${category.id}` : undefined
              }
            />
            {slugChanged && (
              <p
                id={`cat-edit-slug-warn-${category.id}`}
                className="text-xs text-pn-warning-ink"
              >
                <AlertTriangle
                  className="mr-1 inline size-3.5 align-[-2px]"
                  aria-hidden
                />
                /shop?category={category.slug} will stop working. Anyone who
                bookmarked or linked it lands on an empty list.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label id={`cat-edit-parent-${category.id}`}>Parent category</Label>
            <Select
              items={{
                [NO_PARENT]: "None (top level)",
                ...Object.fromEntries(
                  parentCategories
                    .filter((c) => c.id !== category.id)
                    .map((c) => [c.id, c.name])
                ),
              }}
              value={parentId}
              onValueChange={(val) => setParentId(val ?? NO_PARENT)}
            >
              <SelectTrigger aria-labelledby={`cat-edit-parent-${category.id}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_PARENT}>None (top level)</SelectItem>
                {parentCategories
                  // A category cannot be its own parent.
                  .filter((c) => c.id !== category.id)
                  .map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>

          <label className="flex items-center gap-2.5 text-sm">
            <Checkbox
              checked={isActive}
              onCheckedChange={(checked: boolean) => setIsActive(checked)}
            />
            Show in the shop
          </label>

          <DialogFooter>
            <Button type="submit" size="lg" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function DeleteCategoryButton({
  categoryId,
  categoryName,
}: {
  categoryId: string
  /** Names the button, so it does not just announce as "button". */
  categoryName?: string
}) {
  const router = useRouter()

  async function handleDelete() {
    if (
      !confirm(
        `Delete ${categoryName ? `"${categoryName}"` : "this category"}? This cannot be undone.`
      )
    )
      return
    try {
      await deleteCategory(categoryId)
      router.refresh()
      toast.success("Category deleted")
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to delete category"
      )
    }
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={handleDelete}
      aria-label={
        categoryName ? `Delete ${categoryName}` : "Delete this category"
      }
    >
      <Trash2 className="size-4 text-destructive" aria-hidden />
    </Button>
  )
}
