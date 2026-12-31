export const dynamic = "force-dynamic";

import { Plus } from "lucide-react";
import { ActionDialog } from "@/components/shared/action-dialog";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { ListingForm } from "@/components/outlet/listing-form";
import { AdminPagination, FilterTabs } from "@/components/admin/admin-pagination";
import { SearchInput } from "@/components/admin/search-input";
import { SortableHead, readSort } from "@/components/admin/sortable-head";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { pageSlice, safeEnum, safeQueryString } from "@/lib/validation";
import { formatDate } from "@/lib/utils";
import { committedStock } from "@/lib/stock-ledger";

const LISTING_LABELS: Record<string, string> = {
  PENDING: "In review",
  APPROVED: "Approved",
  REJECTED: "Not approved",
  PAUSED: "Paused",
};
const STATUSES = ["PENDING", "APPROVED", "REJECTED", "PAUSED"] as const;
const SORTS = ["name", "paid", "stock", "status", "updated"] as const;

export default async function OutletListingsPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const search = (await props.searchParams) ?? {};
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_listing", "update")) notFound();
  const outletId = access.outlet.id;
  const pathname = `/outlet/${slug}/listings`;

  const status = safeEnum(search.status, [...STATUSES, ""], "");
  const q = safeQueryString(search.search, 100);
  const sort = readSort(search, SORTS, ["updated", "desc"]);
  const at = pageSlice(search.page, 50);

  const listed: Prisma.InventoryWhereInput = { outletId, variant: { product: { kind: "PLATFORM" } } };
  const where: Prisma.InventoryWhereInput = {
    ...listed,
    ...(status && { listingStatus: status }),
    ...(q && {
      variant: {
        product: { kind: "PLATFORM" },
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { sku: { contains: q, mode: "insensitive" } },
          { product: { name: { contains: q, mode: "insensitive" } } },
        ],
      },
    }),
  };
  const orderBy: Prisma.InventoryOrderByWithRelationInput[] = [
    sort.key === "name"
      ? { variant: { product: { name: sort.dir } } }
      : sort.key === "paid"
        ? { supplyPrice: { sort: sort.dir, nulls: "last" } }
        : sort.key === "stock"
          ? { available: sort.dir }
          : sort.key === "status"
            ? { listingStatus: sort.dir }
            : { updatedAt: sort.dir },
    { id: "desc" },
  ];

  const [listings, total, groups, catalogue] = await Promise.all([
    prisma.inventory.findMany({
      where,
      skip: at.skip,
      take: at.take,
      include: {
        variant: {
          select: {
            name: true,
            sku: true,
            heightMinCm: true,
            heightMaxCm: true,
            price: true,
            shopPrice: true,
            product: { select: { name: true, sellChannel: true } },
          },
        },
      },
      orderBy,
    }),
    prisma.inventory.count({ where }),
    prisma.inventory.groupBy({ by: ["listingStatus"], where: listed, _count: { _all: true } }),
    // ponytail: one select of every platform variant. A search box takes its
    // place once the catalogue runs to hundreds.
    prisma.productVariant.findMany({
      where: {
        isActive: true,
        isBundle: false,
        product: { kind: "PLATFORM", status: "PUBLISHED" },
        inventory: { none: { outletId } },
      },
      select: {
        id: true,
        name: true,
        heightMinCm: true,
        heightMaxCm: true,
        price: true,
        shopPrice: true,
        product: { select: { name: true, sellChannel: true } },
      },
      orderBy: [{ product: { name: "asc" } }, { sortOrder: "asc" }],
    }),
  ]);
  // The form edits the shelf count: free + held for orders.
  const committed = await committedStock(access.outlet.id, listings.map((l) => l.variantId));
  const counts = new Map(groups.map((g) => [g.listingStatus, g._count._all]));
  const listedCount = [...counts.values()].reduce((s, n) => s + n, 0);

  const band = (v: { heightMinCm: number | null; heightMaxCm: number | null }) =>
    v.heightMinCm !== null && v.heightMaxCm !== null ? `${v.heightMinCm}–${v.heightMaxCm} cm` : null;
  /** Its in-shop price before this shop sets its own; null when it's online only. */
  const usual = (v: { price: unknown; shopPrice: unknown; product: { sellChannel: string } }) =>
    v.product.sellChannel === "ONLINE" ? null : Number(v.shopPrice ?? v.price);
  const head = { current: sort, pathname, searchParams: search };

  return (
    <>
      <PageHeader
        title="Platform listings"
        description="Peace Nursery products you stock and deliver. Online, customers pay Peace Nursery's price and you're paid the supply price you set here. In your shop you can set your own price. A new listing, or a change to its price or size, goes to the catalogue team first."
        actions={
          catalogue.length > 0 && (
            <ActionDialog
              label="List a product"
              icon={<Plus data-icon="inline-start" />}
              variant="default"
              title="List a catalogue product"
              description={`${catalogue.length} catalogue ${catalogue.length === 1 ? "size" : "sizes"} you don't stock yet. Set what you're paid; the catalogue team checks it first.`}
            >
              <ListingForm
                slug={slug}
                choices={catalogue.map((v) => ({
                  id: v.id,
                  label: `${v.product.name} — ${v.name}`,
                  band: band(v),
                  shopPrice: usual(v),
                }))}
              />
            </ActionDialog>
          )
        }
      />


      <Panel title="Your listings" bodyClassName="p-0">
        {listedCount > 0 && (
          <div className="space-y-3 border-y border-border px-5 py-4">
            <SearchInput placeholder="Product, size or SKU…" label="Search listings" />
            <FilterTabs
              param="status"
              label="Filter by status"
              options={STATUSES.map((s) => ({ value: s, label: LISTING_LABELS[s], count: counts.get(s) ?? 0 }))}
              active={status}
              pathname={pathname}
              searchParams={search}
            />
          </div>
        )}
        {listings.length === 0 ? (
          listedCount > 0 ? (
            <EmptyRow message="No listings match that" hint="Clear the search or the status filter to see everything." />
          ) : (
            <EmptyRow message="Nothing listed yet" hint="Use “List a product” to choose a catalogue product and set what you're paid for it." />
          )
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableHead label="Product" sortKey="name" {...head} />
                  <TableHead className="hidden md:table-cell">Size</TableHead>
                  <SortableHead label="You're paid" sortKey="paid" align="right" {...head} />
                  <TableHead className="text-right">In your shop</TableHead>
                  <SortableHead label="Free to sell" sortKey="stock" align="right" {...head} />
                  <SortableHead label="Status" sortKey="status" {...head} />
                  <SortableHead label="Updated" sortKey="updated" align="right" className="hidden md:table-cell" {...head} />
                  <TableHead>
                    <span className="sr-only">Change</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {listings.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <p className="max-w-72 min-w-40 font-medium whitespace-normal">{row.variant.product.name}</p>
                      <p className="text-xs text-pn-neutral-650"><span className="md:hidden">{row.variant.name} · </span><span className="font-mono">{row.variant.sku}</span></p>
                      {row.listingStatus === "REJECTED" && row.reviewNote && (
                        <p className="max-w-72 truncate text-xs text-pn-neutral-650" title={row.reviewNote}>
                          Catalogue team: {row.reviewNote}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      {row.variant.name}
                      {(band(row.variant) || row.actualHeightCm) && (
                        <p className="text-xs text-pn-neutral-650">
                          {[band(row.variant), row.actualHeightCm && `yours ${row.actualHeightCm} cm`].filter(Boolean).join(" · ")}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      ₹{Number(row.supplyPrice ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {usual(row.variant) === null ? <span className="text-pn-neutral-650">Online only</span> : `₹${Number(row.shopPrice ?? usual(row.variant)).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`}
                    </TableCell>
                    <TableCell
                      className={`text-right tabular-nums ${row.available === 0 ? "font-medium text-pn-warning-ink" : ""}`}
                    >
                      {row.available}
                    </TableCell>
                    <TableCell>
                      <StatusPill
                        status={row.listingStatus === "PENDING" ? "PENDING_REVIEW" : row.listingStatus}
                        label={LISTING_LABELS[row.listingStatus]}
                      />
                    </TableCell>
                    <TableCell className="hidden text-right text-pn-neutral-650 tabular-nums md:table-cell">{formatDate(row.updatedAt)}</TableCell>
                    <TableCell className="w-[1%] text-right">
                      <ActionDialog
                        label="Change"
                        variant="ghost"
                        title={`${row.variant.product.name} — ${row.variant.name}`}
                        description="What you're paid and the size go to the catalogue team first. Your shop price and stock apply at once."
                      >
                      <ListingForm
                        slug={slug}
                        choices={[{ id: row.variantId, label: row.variant.name, band: band(row.variant), shopPrice: usual(row.variant) }]}
                        initial={{
                          variantId: row.variantId,
                          supplyPrice: Number(row.supplyPrice ?? 0),
                          shopPrice: row.shopPrice === null ? null : Number(row.shopPrice),
                          actualHeightCm: row.actualHeightCm,
                          photos: row.listingPhotos,
                          available: row.available + row.reserved + (committed.get(row.variantId) ?? 0),
                        }}
                      />
                      </ActionDialog>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <AdminPagination
              page={at.page}
              totalPages={at.pages(total)}
              total={total}
              pathname={pathname}
              searchParams={search}
              noun={["listing", "listings"]}
            />
          </>
        )}
      </Panel>
    </>
  );
}
