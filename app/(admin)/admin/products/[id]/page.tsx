export const dynamic = "force-dynamic"

import { notFound } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getProductById } from "@/lib/products"
import { getAllCategories } from "@/lib/actions/categories"
import { getProductMarketPrices } from "@/lib/actions/markets"
import { SellingPanel } from "@/components/shared/selling-panel"
import { setSelling } from "@/lib/actions/products"
import { ProductForm } from "@/components/admin/product-form"
import { PageHeader, Panel } from "@/components/admin/page-header";
import { RecordActivity } from "@/components/admin/detail-blocks";
import { productActivity } from "@/lib/admin/activity";
import { ProductChargesForm, ProductCommissionForm } from "@/components/admin/commission-fields";
import { describeProductTerms, draftOf } from "@/lib/commission";
import { CityPricesPanel } from "@/components/admin/city-prices-panel";
import { StatusPill } from "@/components/shared/status-pill";
import { FilterTabs } from "@/components/admin/admin-pagination";
import { AdminSales } from "@/components/shared/sales-insights";
import { can } from "@/lib/auth-guard";

/** The form doesn't use these, and a Prisma Decimal can't cross into the browser. */
const NO_DECIMALS = { commissionPercent: null, commissionFlat: null, commissionMin: null, commissionMax: null, proposedCommissionPercent: null }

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
          options={[
            { value: "sales", label: "Sales" },
            { value: "activity", label: "Activity" },
          ]}
          active={sales ? "sales" : searchParams.tab === "activity" ? "activity" : ""}
          pathname={pathname}
          searchParams={{}}
        />
      )}
    </>
  )
  if (canSeeSales && searchParams.tab === "activity") {
    return (
      <>
        {header}
        <RecordActivity
          items={await productActivity(product.id, { orderHref: (await can("order", "read")) ? (id) => `/admin/orders/${id}` : undefined })}
          pathname={pathname}
          searchParams={searchParams}
        />
      </>
    )
  }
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
      {product.variants.length > 0 && (
        <Panel title="Prices" bodyClassName="p-0">
          <SellingPanel
            channel={product.sellChannel as "BOTH" | "ONLINE" | "SHOP"}
            save={setSelling.bind(null, product.id)}
            sizes={product.variants.map((v) => ({
              id: v.id,
              name: v.name,
              price: Number(v.price),
              comparePrice: v.comparePrice === null ? null : Number(v.comparePrice),
              shopPrice: v.shopPrice === null ? null : Number(v.shopPrice),
            }))}
          />
        </Panel>
      )}
      <ProductForm
        // Only plain values cross into a client component: variant prices
        // and a category's commissionRate are Prisma Decimals.
        initialData={{
          ...product,
          ...NO_DECIMALS,
          variants: product.variants.map((v) => ({
            id: v.id,
            name: v.name,
            sku: v.sku,
            price: Number(v.price),
            comparePrice: v.comparePrice === null ? null : Number(v.comparePrice),
            shopPrice: v.shopPrice === null ? null : Number(v.shopPrice),
          })),
          categories: product.categories.map(({ category }) => ({
            category: { id: category.id, name: category.name },
          })),
        }}
        productTypes={productTypes}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      />
      <Panel
        bodyClassName="p-0"
        title="Commission"
        description={describeProductTerms(product) ? `Now: ${describeProductTerms(product)}` : product.kind === "PLATFORM" ? "Now: supply price for partners" : undefined}
      >
        <ProductCommissionForm
          productId={product.id}
          kind={product.kind}
          initial={draftOf({
            percent: product.commissionPercent == null ? (product.proposedCommissionPercent == null ? null : Number(product.proposedCommissionPercent)) : Number(product.commissionPercent),
            flat: product.commissionFlat == null ? null : Number(product.commissionFlat),
            min: product.commissionMin == null ? null : Number(product.commissionMin),
            max: product.commissionMax == null ? null : Number(product.commissionMax),
          })}
        />
      </Panel>
      <Panel
        bodyClassName="p-0"
        title="Charges to partners"
        description={
          product.kind === "PLATFORM" && product.commissionPercent == null
            ? "Apply once this product sells on commission; on supply price partners aren't charged these."
            : "On top of the commission, per order line. Switch one off and new orders aren't charged it."
        }
      >
        <ProductChargesForm
          productId={product.id}
          initial={{ gst: product.chargeCommissionGst, tcs: product.chargeTcs, gateway: product.chargeGatewayFee }}
        />
      </Panel>
      {cityPrices && (
        <CityPricesPanel markets={cityPrices.markets} variants={cityPrices.variants} />
      )}
    </>
  )
}
