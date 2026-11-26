export const dynamic = "force-dynamic"

import { notFound } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getProductById } from "@/lib/actions/products"
import { getAllCategories } from "@/lib/actions/categories"
import { getProductMarketPrices } from "@/lib/actions/markets"
import { ProductForm } from "@/components/admin/product-form"
import { PageHeader } from "@/components/admin/page-header";
import { CityPricesPanel } from "@/components/admin/city-prices-panel";
import { StatusPill } from "@/components/shared/status-pill";
import { FilterTabs } from "@/components/admin/admin-pagination";
import { AdminSales } from "@/components/shared/sales-insights";
import { can } from "@/lib/auth-guard";

export default async function EditProductPage(
  props: PageProps<"/admin/products/[id]">
) {
  const { id } = await props.params
  const searchParams = (await props.searchParams) ?? {}

  const [product, productTypes, categories, canSeeSales] = await Promise.all([
    getProductById(id),
    prisma.productType.findMany({ orderBy: { name: "asc" } }),
    getAllCategories(),
    can("product", "read"),
  ])

  if (!product) notFound()

  // The form is the default view; ?tab=sales swaps it for who bought it.
  const pathname = `/admin/products/${product.id}`
  const sales = canSeeSales && searchParams.tab === "sales"
  const header = (
    <>
      <PageHeader
        title={product.name}
        back={{ href: "/admin/products", label: "Products" }}
        actions={<StatusPill status={product.status} />}
      />
      {canSeeSales && (
        <FilterTabs
          param="tab"
          label="Product views"
          allLabel="Details"
          options={[{ value: "sales", label: "Sales" }]}
          active={sales ? "sales" : ""}
          pathname={pathname}
          searchParams={{}}
        />
      )}
    </>
  )
  if (sales) {
    return (
      <>
        {header}
        <AdminSales scope={{ productId: product.id }} pathname={pathname} searchParams={searchParams} />
      </>
    )
  }

  // City prices are the platform catalogue's: an outlet product has one
  // price, its outlet's.
  const cityPrices =
    product.kind === "PLATFORM" ? await getProductMarketPrices(product.id) : null

  return (
    <>
      {header}
      <ProductForm
        // Only plain values cross into a client component: variant prices
        // and a category's commissionRate are Prisma Decimals.
        initialData={{
          ...product,
          variants: product.variants.map((v) => ({
            id: v.id,
            name: v.name,
            sku: v.sku,
            price: Number(v.price),
            comparePrice: v.comparePrice === null ? null : Number(v.comparePrice),
          })),
          categories: product.categories.map(({ category }) => ({
            category: { id: category.id, name: category.name },
          })),
        }}
        productTypes={productTypes}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      />
      {cityPrices && (
        <CityPricesPanel markets={cityPrices.markets} variants={cityPrices.variants} />
      )}
    </>
  )
}
