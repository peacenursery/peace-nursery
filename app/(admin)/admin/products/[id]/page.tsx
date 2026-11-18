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

export default async function EditProductPage(
  props: PageProps<"/admin/products/[id]">
) {
  const { id } = await props.params

  const [product, productTypes, categories] = await Promise.all([
    getProductById(id),
    prisma.productType.findMany({ orderBy: { name: "asc" } }),
    getAllCategories(),
  ])

  if (!product) notFound()

  // City prices are the platform catalogue's: an outlet product has one
  // price, its outlet's.
  const cityPrices =
    product.kind === "PLATFORM" ? await getProductMarketPrices(product.id) : null

  return (
    <>
      <PageHeader
        title={product.name}
        back={{ href: "/admin/products", label: "Products" }}
        actions={<StatusPill status={product.status} />}
      />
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
