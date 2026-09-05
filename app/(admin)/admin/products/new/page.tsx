import { prisma } from "@/lib/prisma"
import { getAllCategories } from "@/lib/actions/categories"
import { getQuickZonesForAssortment } from "@/lib/actions/inventory"
import { ProductForm } from "@/components/admin/product-form"
import { PageHeader } from "@/components/admin/page-header";

export default async function NewProductPage() {
  const [productTypes, categories, quickZones] = await Promise.all([
    prisma.productType.findMany({ orderBy: { name: "asc" } }),
    getAllCategories(),
    getQuickZonesForAssortment(),
  ])

  return (
    <div className="space-y-6">
      <PageHeader title="New product" />
      <ProductForm
        productTypes={productTypes}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        quickZones={quickZones}
      />
    </div>
  )
}
