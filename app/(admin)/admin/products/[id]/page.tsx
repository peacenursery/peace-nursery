export const dynamic = "force-dynamic"

import { notFound } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getProductById } from "@/lib/actions/products"
import { getAllCategories } from "@/lib/actions/categories"
import { getQuickZonesForAssortment } from "@/lib/actions/inventory"
import { ProductForm } from "@/components/admin/product-form"
import { PageHeader } from "@/components/admin/page-header";

export default async function EditProductPage(
  props: PageProps<"/admin/products/[id]">
) {
  const { id } = await props.params

  const [product, productTypes, categories, quickZones] = await Promise.all([
    getProductById(id),
    prisma.productType.findMany({ orderBy: { name: "asc" } }),
    getAllCategories(),
    getQuickZonesForAssortment(),
  ])

  if (!product) notFound()

  return (
    <div className="space-y-6">
      <PageHeader title="Edit product" />
      <ProductForm
        initialData={product}
        productTypes={productTypes}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        quickZones={quickZones}
      />
    </div>
  )
}
