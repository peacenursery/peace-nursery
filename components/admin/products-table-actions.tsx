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
import { MoreHorizontal, Pencil, Eye, EyeOff, Trash2 } from "lucide-react"
import { updateProduct, deleteProduct } from "@/lib/actions/products"
import { toast } from "sonner"

export function ProductTableActions({
  productId,
  productStatus,
}: {
  productId: string
  productStatus: string
}) {
  const router = useRouter()

  async function handleTogglePublish() {
    try {
      const newStatus = productStatus === "PUBLISHED" ? "DRAFT" : "PUBLISHED"
      await updateProduct(productId, { status: newStatus })
      router.refresh()
      toast.success(newStatus === "PUBLISHED" ? "Product published" : "Product unpublished")
    } catch {
      toast.error("Failed to update product status")
    }
  }

  async function handleDelete() {
    if (!confirm("Are you sure you want to archive this product?")) return
    try {
      await deleteProduct(productId)
      router.refresh()
      toast.success("Product archived")
    } catch {
      toast.error("Failed to archive product")
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" />}>
        <MoreHorizontal className="h-4 w-4" />
        <span className="sr-only">Actions</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem render={<Link href={`/admin/products/${productId}`} />}>
          <Pencil />
          Edit
        </DropdownMenuItem>
        <DropdownMenuItem onClick={handleTogglePublish}>
          {productStatus === "PUBLISHED" ? <EyeOff /> : <Eye />}
          {productStatus === "PUBLISHED" ? "Unpublish" : "Publish"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={handleDelete}>
          <Trash2 />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
