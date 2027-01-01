export const dynamic = "force-dynamic"

import Link from "next/link"
import Image from "next/image"
import { Plus } from "lucide-react"
import { getProducts } from "@/lib/products"
import { ADMIN_ITEMS_PER_PAGE } from "@/lib/constants"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { SearchInput } from "@/components/admin/search-input"
import { ProductTableActions } from "@/components/admin/products-table-actions"
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header"
import { StatusPill } from "@/components/shared/status-pill"
import {
  AdminPagination,
  FilterTabs,
} from "@/components/admin/admin-pagination"
import { LeafMark } from "@/components/shared/leaf-mark"

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount)
}

const STATUS_FILTERS = [
  { value: "PENDING_REVIEW", label: "Pending review" },
  { value: "PUBLISHED", label: "Published" },
  { value: "DRAFT", label: "Draft" },
  { value: "ARCHIVED", label: "Archived" },
]

export default async function ProductsPage(
  props: PageProps<"/admin/products">
) {
  const searchParams = (await props.searchParams) ?? {}
  const page = Number(searchParams?.page) || 1
  const search =
    typeof searchParams?.search === "string" ? searchParams.search : undefined
  const status =
    typeof searchParams?.status === "string" ? searchParams.status : undefined

  const products = await getProducts({
    page,
    limit: ADMIN_ITEMS_PER_PAGE,
    search,
    status,
    // The table shows each product's primary category.
    withCategories: true,
  })

  return (
    <>
      <PageHeader
        title="Products"
        description="Only published products appear in the shop."
        actions={
          <Button size="sm" asChild>
            <Link href="/admin/products/new">
              <Plus data-icon="inline-start" />
              New product
            </Link>
          </Button>
        }
      />

      <Panel bodyClassName="p-0">
        <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-4">
          <SearchInput placeholder="Search products…" label="Search products" />
          <FilterTabs
            param="status"
            label="Filter by status"
            options={STATUS_FILTERS}
            active={status}
            pathname="/admin/products"
            searchParams={searchParams}
          />
        </div>

        {products.data.length === 0 ? (
          <EmptyRow
            message={search || status ? "No products match that" : "No products yet"}
            hint={
              search || status
                ? "Clear the search or the status filter."
                : "Add one with New product."
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead className="hidden md:table-cell">SKU</TableHead>
                    <TableHead className="hidden md:table-cell">Category</TableHead>
                    <TableHead className="hidden md:table-cell">Sold as</TableHead>
                    <TableHead className="text-right">From</TableHead>
                    <TableHead className="hidden sm:table-cell">Status</TableHead>
                    <TableHead className="w-[1%]" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {products.data.map((product) => {
                    const primaryMedia = product.media[0]
                    const firstVariant = product.variants[0]
                    const primaryCategory = product.categories?.[0]?.category

                    return (
                      <TableRow key={product.id}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            {primaryMedia ? (
                              <Image
                                src={primaryMedia.url}
                                alt=""
                                width={40}
                                height={40}
                                className="size-10 shrink-0 rounded-md object-cover"
                              />
                            ) : (
                              // Says which products still need photography,
                              // rather than a grey square that reads as a
                              // loading state.
                              <span
                                className="flex size-10 shrink-0 items-center justify-center rounded-md bg-pn-sage-100 text-pn-sage-400"
                                title="No image yet"
                              >
                                <LeafMark className="size-4" />
                              </span>
                            )}
                            {/* Cells don't wrap; a long name ran into the SKU column. */}
                            <div className="min-w-36 whitespace-normal">
                              <Link href={`/admin/products/${product.id}`} className="font-medium hover:underline">
                                {product.name}
                              </Link>
                              <StatusPill className="mt-1 flex w-fit sm:hidden" status={product.status} />
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="hidden font-mono text-xs md:table-cell">
                          {firstVariant?.sku ?? "—"}
                        </TableCell>
                        <TableCell className="hidden text-sm md:table-cell">
                          {primaryCategory?.name ?? "—"}
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          {product.kind === "OUTLET" ? (
                            <span className="text-sm">
                              Sold by {product.ownerOutlet?.name ?? "a shop"}
                            </span>
                          ) : (
                            <StatusPill status="PLATFORM" tone="neutral" label="Platform" />
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums whitespace-nowrap">
                          {firstVariant
                            ? formatCurrency(Number(firstVariant.price))
                            : "—"}
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">
                          <StatusPill status={product.status} />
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
                </TableBody>
              </Table>
            </div>

            {/* The old links here rebuilt the URL by hand and carried only
                `search`, so paging out of a filtered list lost the filter. */}
            <AdminPagination
              page={products.page}
              totalPages={products.totalPages}
              total={products.total}
              pathname="/admin/products"
              searchParams={searchParams}
            />
          </>
        )}
      </Panel>
    </>
  )
}
