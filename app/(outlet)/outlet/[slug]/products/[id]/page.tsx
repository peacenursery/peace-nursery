export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { outletCategoryOptions } from "@/lib/outlet-products";
import { idSchema } from "@/lib/validation";
import { Notice, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { OutletProductForm } from "@/components/outlet/outlet-product-form";
import { OutletVariantEditor } from "@/components/outlet/outlet-variant-editor";

export default async function EditOutletProductPage(props: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await props.params;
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

  const [categories, pendingEdit] = await Promise.all([
    outletCategoryOptions(access.outlet.id),
    prisma.changeRequest.findFirst({
      where: { outletId: access.outlet.id, targetId: product.id, kind: "OUTLET_PRODUCT_EDIT", status: "PENDING" },
      select: { createdAt: true },
    }),
  ]);
  const platformCategory = product.categories.find((c) => c.category.ownerOutletId === null);
  const storeCategory = product.categories.find((c) => c.category.ownerOutletId === access.outlet.id);

  return (
    <>
      <PageHeader
        title={product.name}
        back={{ href: `/outlet/${slug}/products`, label: "My products" }}
        actions={<StatusPill status={product.status} />}
      />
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

      <Panel title="Prices and sizes" description="Changes apply straight away.">
        <OutletVariantEditor
          slug={slug}
          productId={product.id}
          variants={product.variants.map((v) => ({
            id: v.id,
            name: v.name,
            price: Number(v.price),
            comparePrice: v.comparePrice === null ? null : Number(v.comparePrice),
            stock: v.inventory[0]?.available ?? 0,
          }))}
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
