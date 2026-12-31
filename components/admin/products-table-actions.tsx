"use client"

import { useState } from "react"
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
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { MoreHorizontal, Pencil, Eye, EyeOff, Archive } from "lucide-react"
import { updateProduct, deleteProduct } from "@/lib/actions/products"
import { toast } from "sonner"
import { errorText } from "@/lib/user-error"

export function ProductTableActions({
  productId,
  productStatus,
}: {
  productId: string
  productStatus: string
}) {
  const router = useRouter()
  const [archiving, setArchiving] = useState(false)

  async function setStatus(status: string, done: string) {
    try {
      await updateProduct(productId, { status })
      router.refresh()
      toast.success(done)
    } catch (error) {
      toast.error(errorText(error, "Failed to update product status"))
    }
  }

  const handleTogglePublish = () =>
    productStatus === "PUBLISHED"
      ? setStatus("DRAFT", "Product unpublished")
      : setStatus("PUBLISHED", "Product published")

  return (
    <>
    <ConfirmDialog
      open={archiving}
      onOpenChange={setArchiving}
      title="Archive this product?"
      confirm="Archive product"
      destructive
      onConfirm={async () => {
        await deleteProduct(productId)
        router.refresh()
        toast.success("Product archived")
      }}
    >
      It leaves the website and every shop straight away. Past orders keep it.
    </ConfirmDialog>
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" />}>
        <MoreHorizontal aria-hidden />
        <span className="sr-only">Actions</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem render={<Link href={`/admin/products/${productId}`} />}>
          <Pencil />
          Edit
        </DropdownMenuItem>
        {productStatus === "PENDING_REVIEW" ? (
          // Reviewed on Approvals: the commission is agreed and the outlet
          // gets a reason there, which a one-click publish would skip.
          <DropdownMenuItem render={<Link href="/admin/approvals?kind=product" />}>
            <Eye />
            Review on Approvals
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onClick={handleTogglePublish}>
            {productStatus === "PUBLISHED" ? <EyeOff /> : <Eye />}
            {productStatus === "PUBLISHED" ? "Unpublish" : "Publish"}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => setArchiving(true)}>
          <Archive />
          Archive
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    </>
  )
}
