export const dynamic = "force-dynamic"

import Link from "next/link"
import Image from "next/image"
import { getProducts } from "@/lib/actions/products"
import { ADMIN_ITEMS_PER_PAGE } from "@/lib/constants"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Plus } from "lucide-react"
import { SearchInput } from "@/components/admin/search-input"
import { ProductTableActions } from "@/components/admin/products-table-actions"
import { PageHeader } from "@/components/admin/page-header";

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount)
}

export default async function ProductsPage(
  props: PageProps<"/admin/products">
) {
  const searchParams = await props.searchParams
  const page = Number(searchParams?.page) || 1
  const search =
    typeof searchParams?.search === "string"
      ? searchParams.search
      : undefined

  const products = await getProducts({
    page,
    limit: ADMIN_ITEMS_PER_PAGE,
    search,
  })

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products"
        description="Ten products, one nursery. Status controls whether a product is visible in the shop at all."
        actions={
          <Button size="sm" asChild>
            <Link href="/admin/products/new">
              <Plus data-icon="inline-start" />
              New product
            </Link>
          </Button>
        }
      />

      <SearchInput placeholder="Search products…" label="Search products" />

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>SKU</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Mode</TableHead>
              <TableHead>Price</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-[50px]" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {products.data.map((product) => {
              const primaryMedia = product.media[0]
              const firstVariant = product.variants[0]
              const primaryCategory = product.categories[0]?.category

              return (
                <TableRow key={product.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      {primaryMedia ? (
                        <Image
                          src={primaryMedia.url}
                          alt={primaryMedia.alt ?? product.name}
                          width={40}
                          height={40}
                          className="rounded-md object-cover"
                        />
                      ) : (
                        <div className="h-10 w-10 rounded-md bg-muted" />
                      )}
                      <span className="font-medium">{product.name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-sm">
                    {firstVariant?.sku ?? "—"}
                  </TableCell>
                  <TableCell>{primaryCategory?.name ?? "—"}</TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      {product.standardEnabled && (
                        <Badge variant="outline">Standard</Badge>
                      )}
                      {product.quickEnabled && (
                        <Badge variant="secondary">Quick</Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    {firstVariant
                      ? formatCurrency(Number(firstVariant.price))
                      : "—"}
                  </TableCell>
                  <TableCell>
                    {product.status === "PUBLISHED" && (
                      <Badge>Published</Badge>
                    )}
                    {product.status === "DRAFT" && (
                      <Badge variant="secondary">Draft</Badge>
                    )}
                    {product.status === "ARCHIVED" && (
                      <Badge
                        variant="outline"
                        className="text-muted-foreground"
                      >
                        Archived
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <ProductTableActions
                      productId={product.id}
                      productStatus={product.status}
                    />
                  </TableCell>
                </TableRow>
              )
            })}
            {products.data.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-8 text-center text-muted-foreground"
                >
                  No products found
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {products.totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            Showing {(products.page - 1) * products.limit + 1} to{" "}
            {Math.min(products.page * products.limit, products.total)} of{" "}
            {products.total} products
          </p>
          <div className="flex gap-2">
            {products.page > 1 && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/admin/products?page=${products.page - 1}${search ? `&search=${search}` : ""}`}>
                  Previous
                </Link>
              </Button>
            )}
            {products.page < products.totalPages && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/admin/products?page=${products.page + 1}${search ? `&search=${search}` : ""}`}>
                  Next
                </Link>
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
