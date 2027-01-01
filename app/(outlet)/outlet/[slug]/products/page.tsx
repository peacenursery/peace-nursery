export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { Button } from "@/components/ui/button";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { AdminPagination, FilterTabs } from "@/components/admin/admin-pagination";
import { ProductTabs } from "@/components/outlet/product-tabs";
import { SearchInput } from "@/components/admin/search-input";
import { SortableHead, readSort } from "@/components/admin/sortable-head";
import { Thumb } from "@/components/admin/detail-blocks";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { describeProductTerms } from "@/lib/commission";
import { pageSlice, safeQueryString } from "@/lib/validation";
import { formatDate } from "@/lib/utils";

const STATUS_VIEWS = { live: "PUBLISHED", review: "PENDING_REVIEW", back: "REJECTED" } as const;
const SORTS = ["name", "price", "stock", "status", "updated"] as const;
const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export default async function OutletProductsPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const search = (await props.searchParams) ?? {};
  const access = await requireOutletPage(slug);
  // Page-level check, not only the menu: a packer can't reach this by URL.
  if (!outletCan(access, "outlet_product", "update") && !outletCan(access, "outlet_product", "create")) notFound();
  const outletId = access.outlet.id;
  const pathname = `/outlet/${slug}/products`;

  const view = (Object.keys(STATUS_VIEWS) as Array<keyof typeof STATUS_VIEWS>).find((k) => k === search.status) ?? null;
  const q = safeQueryString(search.search, 100);
  const sort = readSort(search, SORTS, ["updated", "desc"]);
  const at = pageSlice(search.page, 50);

  const base = { ownerOutletId: outletId, kind: "OUTLET" };
  const where: Prisma.ProductWhereInput = {
    ...base,
    status: view ? STATUS_VIEWS[view] : { not: "ARCHIVED" },
    ...(q && {
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { variants: { some: { sku: { contains: q, mode: "insensitive" } } } },
      ],
    }),
  };
  const shelf = { inventory: { where: { outletId }, select: { available: true } } };

  // Price and stock are aggregates over variants, which Prisma can't order by:
  // those two sort the matching products here and load only the page.
  // ponytail: in-memory sort of one outlet's products; an ORDER BY on a
  // subquery if an outlet ever lists tens of thousands.
  let pageIds: string[] | null = null;
  let total: number;
  if (sort.key === "price" || sort.key === "stock") {
    const all = await prisma.product.findMany({
      where,
      select: { id: true, variants: { select: { price: true, ...shelf } } },
    });
    const value = (p: (typeof all)[number]) =>
      p.variants.length === 0
        ? null
        : sort.key === "price"
          ? Math.min(...p.variants.map((v) => Number(v.price)))
          : p.variants.reduce((s, v) => s + (v.inventory[0]?.available ?? 0), 0);
    const sign = sort.dir === "asc" ? 1 : -1;
    const keyed = all.map((p) => ({ id: p.id, v: value(p) }));
    keyed.sort((a, b) =>
      a.v === b.v ? b.id.localeCompare(a.id) : a.v === null ? 1 : b.v === null ? -1 : (a.v - b.v) * sign
    );
    total = keyed.length;
    pageIds = keyed.slice(at.skip, at.skip + at.take).map((k) => k.id);
  } else {
    total = await prisma.product.count({ where });
  }

  const orderBy: Prisma.ProductOrderByWithRelationInput[] =
    sort.key === "name"
      ? [{ name: sort.dir }, { id: "desc" }]
      : sort.key === "status"
        ? [{ status: sort.dir }, { updatedAt: "desc" }, { id: "desc" }]
        : [{ updatedAt: sort.dir }, { id: "desc" }];

  const [rows, groups, pending] = await Promise.all([
    prisma.product.findMany({
      where: pageIds ? { id: { in: pageIds } } : where,
      ...(pageIds ? {} : { orderBy, skip: at.skip, take: at.take }),
      select: {
        id: true,
        name: true,
        status: true,
        reviewNote: true,
        updatedAt: true,
        commissionPercent: true,
        commissionFlat: true,
        commissionMin: true,
        commissionMax: true,
        proposedCommissionPercent: true,
        media: { select: { url: true }, orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1 },
        variants: { select: { price: true, ...shelf }, orderBy: { sortOrder: "asc" } },
      },
    }),
    prisma.product.groupBy({ by: ["status"], where: base, _count: { _all: true } }),
    prisma.changeRequest.findMany({
      where: { outletId, kind: { in: ["OUTLET_PRODUCT_EDIT", "COMMISSION"] }, status: "PENDING" },
      select: { targetId: true, kind: true },
    }),
  ]);
  const products = pageIds ? pageIds.map((id) => rows.find((r) => r.id === id)!).filter(Boolean) : rows;
  const counts = new Map(groups.map((g) => [g.status, g._count._all]));
  const pendingEdits = new Set(pending.filter((r) => r.kind === "OUTLET_PRODUCT_EDIT").map((r) => r.targetId));
  const pendingCommission = new Set(pending.filter((r) => r.kind === "COMMISSION").map((r) => r.targetId));
  const anyProducts = [...counts.entries()].some(([s, n]) => s !== "ARCHIVED" && n > 0);

  const newProduct = outletCan(access, "outlet_product", "create") && (
    <Button className="h-13 rounded-2xl bg-pn-marigold px-5! text-[0.9375rem] font-bold text-pn-charcoal hover:bg-pn-gold-500" asChild>
      <Link href={`/outlet/${slug}/products/new`}>
        <Plus data-icon="inline-start" />
        Add your own product
      </Link>
    </Button>
  );
  const head = { current: sort, pathname, searchParams: search };

  return (
    <>
      <PageHeader
        title="Products"
        description="Things only your shop sells. Peace Nursery checks each one before customers see it. Price and stock are yours to change any time."
        actions={anyProducts && newProduct}
      />
      <ProductTabs slug={slug} outletId={outletId} active="own" />
      <Panel bodyClassName="p-0">
        {anyProducts && (
          <div className="space-y-3 border-b border-border px-5 py-4">
            <SearchInput placeholder="Product name or SKU…" label="Search products" />
            <FilterTabs
              param="status"
              label="Product views"
              options={[
                { value: "live", label: "Live", count: counts.get("PUBLISHED") ?? 0 },
                { value: "review", label: "In review", count: counts.get("PENDING_REVIEW") ?? 0 },
                { value: "back", label: "Sent back", count: counts.get("REJECTED") ?? 0 },
              ]}
              active={view ?? ""}
              pathname={pathname}
              searchParams={search}
            />
          </div>
        )}
        {products.length === 0 ? (
          anyProducts ? (
            <EmptyRow message="No products match that" hint="Clear the search or pick another view to see everything." />
          ) : (
            <EmptyRow
              message="No products of your own yet"
              hint="Add the first one — it goes to review straight away."
              action={newProduct}
            />
          )
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableHead label="Product" sortKey="name" {...head} />
                  <TableHead className="hidden text-right md:table-cell">Sizes</TableHead>
                  <SortableHead label="Price from" sortKey="price" align="right" {...head} />
                  <SortableHead label="On shelf" sortKey="stock" align="right" {...head} />
                  <TableHead className="hidden lg:table-cell">Commission</TableHead>
                  <SortableHead label="Status" sortKey="status" {...head} />
                  <SortableHead label="Updated" sortKey="updated" align="right" className="hidden md:table-cell" {...head} />
                </TableRow>
              </TableHeader>
              <TableBody>
                {products.map((p) => {
                  const prices = p.variants.map((v) => Number(v.price));
                  const stock = p.variants.reduce((s, v) => s + (v.inventory[0]?.available ?? 0), 0);
                  const terms = describeProductTerms(p);
                  return (
                    <TableRow key={p.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Thumb src={p.media[0]?.url} />
                          <div className="min-w-0">
                            <Link
                              href={`/outlet/${slug}/products/${p.id}`}
                              className="block max-w-72 min-w-40 font-medium whitespace-normal text-pn-green-700 underline-offset-4 hover:underline"
                            >
                              {p.name}
                            </Link>
                            {p.status === "REJECTED" && p.reviewNote && (
                              <p className="max-w-72 truncate text-xs text-pn-neutral-650" title={p.reviewNote}>
                                Catalogue team: {p.reviewNote}
                              </p>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums md:table-cell">{p.variants.length}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {prices.length ? rupees(Math.min(...prices)) : "—"}
                      </TableCell>
                      <TableCell
                        className={`text-right tabular-nums ${stock === 0 ? "font-medium text-pn-warning-ink" : ""}`}
                      >
                        {stock}
                      </TableCell>
                      <TableCell className="hidden lg:table-cell">
                        {terms ? (
                          <span>{terms}</span>
                        ) : p.proposedCommissionPercent != null ? (
                          <span className="text-pn-neutral-650">{p.proposedCommissionPercent}% offered · in review</span>
                        ) : (
                          <span className="text-pn-neutral-650">Not agreed</span>
                        )}
                        {pendingCommission.has(p.id) && (
                          <p className="text-xs text-pn-warning-ink">New rate in review</p>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          <StatusPill status={p.status} label={p.status === "REJECTED" ? "Sent back" : undefined} />
                          {pendingEdits.has(p.id) && <StatusPill status="PENDING_REVIEW" label="Edit in review" />}
                        </div>
                      </TableCell>
                      <TableCell className="hidden text-right text-pn-neutral-650 tabular-nums md:table-cell">{formatDate(p.updatedAt)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <AdminPagination
              page={at.page}
              totalPages={at.pages(total)}
              total={total}
              pathname={pathname}
              searchParams={search}
              noun={["product", "products"]}
            />
          </>
        )}
      </Panel>
    </>
  );
}
