export const dynamic = "force-dynamic";

import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { Button } from "@/components/ui/button";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { pageSlice } from "@/lib/validation";

export default async function OutletProductsPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const search = (await props.searchParams) ?? {};
  const access = await requireOutletPage(slug);

  const where = { ownerOutletId: access.outlet.id, kind: "OUTLET" };
  const at = pageSlice(search.page, 20);
  const total = await prisma.product.count({ where });
  const products = await prisma.product.findMany({
    where,
    skip: at.skip,
    take: at.take,
    select: {
      id: true,
      name: true,
      status: true,
      reviewNote: true,
      variants: { select: { price: true }, orderBy: { sortOrder: "asc" } },
      _count: { select: { variants: true } },
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });
  const pendingEdits = new Set(
    (
      await prisma.changeRequest.findMany({
        where: { outletId: access.outlet.id, kind: "OUTLET_PRODUCT_EDIT", status: "PENDING" },
        select: { targetId: true },
      })
    ).map((r) => r.targetId)
  );

  const newProduct = outletCan(access, "outlet_product", "create") && (
    <Button className="h-11 md:h-8" asChild>
      <Link href={`/outlet/${slug}/products/new`}>
        <Plus data-icon="inline-start" />
        New product
      </Link>
    </Button>
  );

  return (
    <>
      <PageHeader
        title="My products"
        description="Plants and things only your nursery sells. Each one is checked by our catalogue team before customers see it; your price and stock are yours to change any time."
        actions={total > 0 && newProduct}
      />
      <Panel bodyClassName="p-0">
        {products.length === 0 ? (
          <EmptyRow
            message="No products of your own yet"
            hint="Add the first one — it goes to review straight away."
            action={newProduct}
          />
        ) : (
          <ul className="divide-y">
            {products.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/outlet/${slug}/products/${p.id}`}
                  className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-muted/50"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="font-medium">{p.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {p._count.variants} size{p._count.variants === 1 ? "" : "s"}
                      {p.variants.length > 0 &&
                        ` · from ₹${Math.min(...p.variants.map((v) => Number(v.price))).toLocaleString("en-IN")}`}
                    </p>
                    {p.status === "REJECTED" && p.reviewNote && (
                      <p className="text-sm text-muted-foreground">Catalogue team: {p.reviewNote}</p>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      <StatusPill status={p.status} />
                      {pendingEdits.has(p.id) && <StatusPill status="PENDING_REVIEW" label="Edit in review" />}
                    </div>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
        <AdminPagination
          page={at.page}
          totalPages={at.pages(total)}
          total={total}
          pathname={`/outlet/${slug}/products`}
          searchParams={search}
          noun={["product", "products"]}
        />
      </Panel>
    </>
  );
}
