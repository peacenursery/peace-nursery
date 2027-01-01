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
import { cn } from "@/lib/utils";
import { SELL_CHANNEL_LABELS } from "@/lib/constants";
import { ItemThumb } from "@/components/shared/item-thumb";
import { ProductTabs } from "@/components/outlet/product-tabs";
import { committedStock } from "@/lib/stock-ledger";

const LISTING_LABELS: Record<string, string> = {
  PENDING: "In review",
  APPROVED: "Approved",
  REJECTED: "Not approved",
  PAUSED: "Paused",
};
const STATUSES = ["PENDING", "APPROVED", "REJECTED", "PAUSED"] as const;
const CHANNEL_TONE: Record<string, string> = {
  BOTH: "bg-pn-green-100 text-pn-green-900",
  ONLINE: "bg-pn-info-tint text-pn-info-ink",
  SHOP: "bg-pn-gold-200 text-pn-charcoal",
};
const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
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

  const [listings, total, groups, low, catalogue] = await Promise.all([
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
            product: { select: { name: true, sellChannel: true, media: { where: { isPrimary: true }, take: 1, select: { url: true } } } },
          },
        },
      },
      orderBy,
    }),
    prisma.inventory.count({ where }),
    prisma.inventory.groupBy({ by: ["listingStatus"], where: listed, _count: { _all: true } }),
    prisma.inventory.count({ where: { ...listed, listingStatus: "APPROVED", available: { lte: prisma.inventory.fields.lowStockThreshold } } }),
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
        title="Products"
        description={`${listedCount} from Peace Nursery${low > 0 ? `, ${low} running low` : ""}. They set the online price, you set the price in your shop.`}
        actions={
          catalogue.length > 0 && (
            <ActionDialog
              label="Add a product"
              triggerClassName="h-13 rounded-2xl bg-pn-marigold px-5! text-[0.9375rem] font-bold text-pn-charcoal hover:bg-pn-gold-500"
              icon={<Plus data-icon="inline-start" />}
              variant="default"
              title="Add a Peace Nursery product"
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
      <ProductTabs slug={slug} outletId={outletId} active="catalogue" />
      <Panel bodyClassName="p-0">
        {listedCount > 0 && (
          <div className="space-y-3 border-b border-border px-5 py-4">
            <SearchInput placeholder="Product, size or SKU…" label="Search products" />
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
            <EmptyRow message="No products match that" hint="Clear the search or the status filter to see everything." />
          ) : (
            <EmptyRow message="Nothing listed yet" hint="Use “Add a product” to choose a catalogue product and set what you're paid for it." />
          )
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableHead label="Product" sortKey="name" {...head} />
                  <TableHead className="hidden md:table-cell">Where it&apos;s sold</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Online</TableHead>
                  <TableHead className="text-right">In your shop</TableHead>
                  <SortableHead label="Left" sortKey="stock" align="right" {...head} />
                  <SortableHead label="You're paid" sortKey="paid" align="right" className="hidden lg:table-cell" {...head} />
                  <TableHead>
                    <span className="sr-only">Change</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {listings.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <ItemThumb src={row.variant.product.media[0]?.url} className="size-13 max-sm:hidden" />
                        <div className="min-w-0">
                          <p className="max-w-72 font-bold whitespace-normal max-sm:max-w-24">{row.variant.product.name}</p>
                          <p className="text-[0.8125rem] text-pn-neutral-650 max-sm:max-w-28 max-sm:whitespace-normal">
                            {[row.variant.name, band(row.variant), row.actualHeightCm && `yours ${row.actualHeightCm} cm`].filter(Boolean).join(" · ")}
                          </p>
                          {row.listingStatus !== "APPROVED" && (
                            <StatusPill className="mt-1" status={row.listingStatus === "PENDING" ? "PENDING_REVIEW" : row.listingStatus} label={LISTING_LABELS[row.listingStatus]} />
                          )}
                          {row.listingStatus === "REJECTED" && row.reviewNote && <p className="mt-1 max-w-72 text-xs whitespace-normal text-pn-neutral-650">Peace Nursery: {row.reviewNote}</p>}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", CHANNEL_TONE[row.variant.product.sellChannel])}>{SELL_CHANNEL_LABELS[row.variant.product.sellChannel]}</span>
                    </TableCell>
                    <TableCell className="hidden text-right font-bold tabular-nums sm:table-cell">
                      {row.variant.product.sellChannel === "SHOP" ? <span className="font-normal text-pn-neutral-650">Not sold</span> : rupees(Number(row.variant.price))}
                    </TableCell>
                    <TableCell className="text-right font-bold tabular-nums">
                      {usual(row.variant) === null ? <span className="font-normal text-pn-neutral-650">Not sold</span> : rupees(Number(row.shopPrice ?? usual(row.variant)))}
                    </TableCell>
                    <TableCell className={cn("text-right font-bold tabular-nums", row.available <= row.lowStockThreshold && "text-pn-warning-ink")}>
                      {row.available}
                      {row.available <= row.lowStockThreshold && <span className="ml-1 text-xs font-medium">{row.available === 0 ? "out" : "low"}</span>}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums lg:table-cell">{rupees(Number(row.supplyPrice ?? 0))}</TableCell>
                    <TableCell className="w-[1%] text-right max-sm:pl-0">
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
              noun={["product", "products"]}
            />
          </>
        )}
      </Panel>
    </>
  );
}
