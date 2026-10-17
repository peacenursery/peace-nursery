export const dynamic = "force-dynamic"

import { notFound } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getProductById } from "@/lib/actions/products"
import { getAllCategories } from "@/lib/actions/categories"
import { getProductMarketPrices } from "@/lib/actions/markets"
import { ProductForm } from "@/components/admin/product-form"
import { PageHeader } from "@/components/admin/page-header";
import { CityPricesPanel } from "@/components/admin/city-prices-panel";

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
    <div className="space-y-6">
      <PageHeader title="Edit product" />
      <ProductForm
        initialData={product}
        productTypes={productTypes}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      />
      {cityPrices && (
        <CityPricesPanel markets={cityPrices.markets} variants={cityPrices.variants} />
      )}
    </div>
  )
}
