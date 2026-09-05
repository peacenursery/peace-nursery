"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { createCategory, deleteCategory } from "@/lib/actions/categories"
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
import { Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"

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
  const [parentId, setParentId] = useState<string>("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const router = useRouter()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name || !slug) return
    setIsSubmitting(true)
    try {
      await createCategory({ name, slug, parentId: parentId || undefined })
      setOpen(false)
      setName("")
      setSlug("")
      setParentId("")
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
      <DialogTrigger render={<Button />}>
        <Plus />
        Add Category
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Category</DialogTitle>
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
              <Select value={parentId} onValueChange={(val) => setParentId(val ?? "")}>
                <SelectTrigger aria-labelledby="cat-parent">
                  <SelectValue placeholder="None (root category)" />
                </SelectTrigger>
                <SelectContent>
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
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Creating..." : "Create Category"}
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
