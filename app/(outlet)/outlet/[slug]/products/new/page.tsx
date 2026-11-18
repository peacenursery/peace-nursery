export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { outletCategoryOptions } from "@/lib/outlet-products";
import { PageHeader } from "@/components/admin/page-header";
import { OutletProductForm } from "@/components/outlet/outlet-product-form";

export default async function NewOutletProductPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_product", "create")) notFound();
  const categories = await outletCategoryOptions(access.outlet.id);

  return (
    <>
      <PageHeader
        title="New product"
        back={{ href: `/outlet/${slug}/products`, label: "My products" }}
        description="Customers see it under your nursery's name once our catalogue team approves it."
      />
      <OutletProductForm
        slug={slug}
        platformCategories={categories.platform}
        storeCategories={categories.own}
        outletName={access.outlet.name}
      />
    </>
  );
}
