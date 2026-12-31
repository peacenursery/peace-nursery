export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { outletCategoryOptions } from "@/lib/outlet-products";
import { idSchema } from "@/lib/validation";
import { Notice, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { OutletProductForm } from "@/components/outlet/outlet-product-form";
import { SellingPanel } from "@/components/shared/selling-panel";
import { AddSize } from "@/components/outlet/add-size";
import { setOutletSelling } from "@/lib/actions/outlet";
import { FilterTabs } from "@/components/admin/admin-pagination";
import { OutletSales } from "@/components/shared/sales-insights";
import { RecordActivity } from "@/components/admin/detail-blocks";
import { productActivity } from "@/lib/admin/activity";
import { CommissionOffer } from "@/components/outlet/commission-offer";
import { describeCharges, describeProductTerms } from "@/lib/commission";

export default async function EditOutletProductPage(props: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug, id } = await props.params;
  const searchParams = (await props.searchParams) ?? {};
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_product", "update")) notFound();
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) notFound();

  // Scoped to this outlet in the query itself: another outlet's product id
  // is simply not found here.
  const product = await prisma.product.findFirst({
    where: { id: parsed.data, ownerOutletId: access.outlet.id, kind: "OUTLET" },
    include: {
      categories: { include: { category: { select: { id: true, ownerOutletId: true } } } },
      media: { orderBy: { sortOrder: "asc" }, select: { url: true } },
      variants: {
        orderBy: { sortOrder: "asc" },
        include: { inventory: { where: { outletId: access.outlet.id }, select: { available: true } } },
      },
    },
  });
  if (!product) notFound();

  // ?tab=sales: who bought it from this outlet. The form stays the default.
  const pathname = `/outlet/${slug}/products/${product.id}`;
  const canSeeSales = outletCan(access, "outlet_order", "read");
  const header = (
    <>
      <PageHeader
        title={product.name}
        back={{ href: `/outlet/${slug}/products`, label: "My products" }}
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
          active={searchParams.tab === "sales" || searchParams.tab === "activity" ? String(searchParams.tab) : ""}
          pathname={pathname}
          searchParams={{}}
        />
      )}
    </>
  );
  if (canSeeSales && searchParams.tab === "activity") {
    return (
      <>
        {header}
        <RecordActivity items={await productActivity(product.id, { shop: access.outlet.id })} pathname={pathname} searchParams={searchParams} />
      </>
    );
  }
  if (canSeeSales && searchParams.tab === "sales") {
    return (
      <>
        {header}
        <OutletSales access={access} scope={{ productId: product.id }} pathname={pathname} searchParams={searchParams} />
      </>
    );
  }

  const [categories, pendingEdit, pendingCommission] = await Promise.all([
    outletCategoryOptions(access.outlet.id),
    prisma.changeRequest.findFirst({
      where: { outletId: access.outlet.id, targetId: product.id, kind: "OUTLET_PRODUCT_EDIT", status: "PENDING" },
      select: { createdAt: true },
    }),
    prisma.changeRequest.findFirst({
      where: { outletId: access.outlet.id, targetId: product.id, kind: "COMMISSION", status: "PENDING" },
      select: { payload: true },
    }),
  ]);
  const pendingOffer = (pendingCommission?.payload as { percent?: number } | undefined)?.percent ?? null;
  const platformCategory = product.categories.find((c) => c.category.ownerOutletId === null);
  const storeCategory = product.categories.find((c) => c.category.ownerOutletId === access.outlet.id);

  return (
    <>
      {header}
      {product.status === "REJECTED" && product.reviewNote && (
        <Notice tone="danger" title="Not approved">
          Catalogue team: {product.reviewNote}
        </Notice>
      )}
      {pendingEdit && (
        <Notice title="Your last changes are with the catalogue team">
          Customers see the current version until they approve them.
        </Notice>
      )}

      <Panel title="Prices and sizes" actions={<AddSize slug={slug} productId={product.id} channel={product.sellChannel} />} bodyClassName="p-0">
        <SellingPanel
          channel={product.sellChannel as "BOTH" | "ONLINE" | "SHOP"}
          save={setOutletSelling.bind(null, slug, product.id)}
          sizes={product.variants.map((v) => ({
            id: v.id,
            name: v.name,
            price: Number(v.price),
            comparePrice: v.comparePrice === null ? null : Number(v.comparePrice),
            shopPrice: v.shopPrice === null ? null : Number(v.shopPrice),
            stock: v.inventory[0]?.available ?? 0,
          }))}
        />
      </Panel>

      <Panel
        title="Commission"
        description={
          describeCharges(product)
            ? `What Peace Nursery keeps from each sale of this product. ${describeCharges(product)} on it.`
            : "What Peace Nursery keeps from each sale of this product, plus GST on the commission, TCS and, on online payments, the gateway fee."
        }
        bodyClassName="p-0"
      >
        <CommissionOffer
          slug={slug}
          productId={product.id}
          agreed={describeProductTerms(product)}
          offered={product.proposedCommissionPercent == null ? null : Number(product.proposedCommissionPercent)}
          pendingOffer={pendingOffer}
          price={Number(product.variants[0]?.price ?? 0)}
        />
      </Panel>

      <OutletProductForm
        slug={slug}
        productId={product.id}
        platformCategories={categories.platform}
        storeCategories={categories.own}
        outletName={access.outlet.name}
        prices={product.variants.map((v) => ({ price: Number(v.price), comparePrice: v.comparePrice === null ? null : Number(v.comparePrice) }))}
        initial={{
          name: product.name,
          shortDescription: product.shortDescription ?? "",
          description: product.description ?? "",
          careGuide: product.careGuide ?? "",
          platformCategoryId: platformCategory?.categoryId ?? "",
          outletCategoryId: storeCategory?.categoryId ?? null,
          deliveryRestriction: product.deliveryRestriction === "LOCAL_ONLY" ? "LOCAL_ONLY" : "NONE",
          images: product.media.map((m) => m.url),
        }}
      />
    </>
  );
}
