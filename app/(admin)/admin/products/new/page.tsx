import { prisma } from "@/lib/prisma"
import { getAllCategories } from "@/lib/actions/categories"
import { ProductForm } from "@/components/admin/product-form"
import { PageHeader } from "@/components/admin/page-header";

export default async function NewProductPage() {
  const [productTypes, categories] = await Promise.all([
    prisma.productType.findMany({ orderBy: { name: "asc" } }),
    getAllCategories(),
  ])

  return (
    <>
      <PageHeader
        title="New product"
        back={{ href: "/admin/products", label: "Products" }}
      />
      <ProductForm
        productTypes={productTypes}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      />
    </>
  )
}
