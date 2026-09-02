import { prisma } from "@/lib/prisma"
import { getAllCategories } from "@/lib/actions/categories"
import { ProductForm } from "@/components/admin/product-form"

export default async function NewProductPage() {
  const [productTypes, categories] = await Promise.all([
    prisma.productType.findMany({ orderBy: { name: "asc" } }),
    getAllCategories(),
  ])

  return (
    <div className="space-y-6">
      <h2 className="font-display text-2xl font-bold">New Product</h2>
      <ProductForm
        productTypes={productTypes}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      />
    </div>
  )
}
