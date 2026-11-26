export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { ListingForm } from "@/components/outlet/listing-form";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { pageSlice } from "@/lib/validation";

const LISTING_LABELS: Record<string, string> = {
  PENDING: "In review",
  APPROVED: "Approved",
  REJECTED: "Not approved",
  PAUSED: "Paused",
};

export default async function OutletListingsPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const search = (await props.searchParams) ?? {};
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_listing", "update")) notFound();
  const outletId = access.outlet.id;
  const listed = { outletId, variant: { product: { kind: "PLATFORM" } } };
  const at = pageSlice(search.page, 20);

  const [listings, total, catalogue] = await Promise.all([
    prisma.inventory.findMany({
      where: listed,
      skip: at.skip,
      take: at.take,
      include: {
        variant: {
          select: {
            name: true,
            heightMinCm: true,
            heightMaxCm: true,
            product: { select: { name: true } },
          },
        },
      },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    }),
    prisma.inventory.count({ where: listed }),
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
        product: { select: { name: true } },
      },
      orderBy: [{ product: { name: "asc" } }, { sortOrder: "asc" }],
    }),
  ]);

  const band = (v: { heightMinCm: number | null; heightMaxCm: number | null }) =>
    v.heightMinCm !== null && v.heightMaxCm !== null ? `${v.heightMinCm}–${v.heightMaxCm} cm` : null;

  return (
    <>
      <PageHeader
        title="Platform listings"
        description="Peace Nursery products you stock and deliver. Customers pay Peace Nursery's price; you're paid the supply price you set here. A new listing, or a change to its price or size, goes to the catalogue team first."
      />

      {/* Nothing left to list: no panel whose only content says so. */}
      {catalogue.length > 0 && (
        <Panel title="List another product">
          <ListingForm
            slug={slug}
            choices={catalogue.map((v) => ({
              id: v.id,
              label: `${v.product.name} — ${v.name}`,
              band: band(v),
            }))}
          />
        </Panel>
      )}

      <Panel title={`Your listings (${total})`} bodyClassName="p-0">
        {listings.length === 0 ? (
          <EmptyRow message="Nothing listed yet" hint="Choose a catalogue product above and set what you're paid for it." />
        ) : (
          <ul className="divide-y">
            {listings.map((row) => (
              <li key={row.id}>
                {/* The whole row opens the form; the current terms show without opening it. */}
                <details className="group">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 hover:bg-muted/40">
                    <span className="min-w-0 space-y-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">
                          {row.variant.product.name} — {row.variant.name}
                        </span>
                        <StatusPill status={row.listingStatus} label={LISTING_LABELS[row.listingStatus]} />
                      </span>
                      <span className="block text-sm text-muted-foreground">
                        You&apos;re paid ₹{Number(row.supplyPrice ?? 0).toLocaleString("en-IN")} · {row.available} in stock
                      </span>
                      {row.listingStatus === "REJECTED" && row.reviewNote && (
                        <span className="block text-sm text-muted-foreground">Catalogue team: {row.reviewNote}</span>
                      )}
                    </span>
                    <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-primary">
                      Change
                      <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
                    </span>
                  </summary>
                  <div className="px-5 pb-5">
                    <ListingForm
                      slug={slug}
                      choices={[{ id: row.variantId, label: row.variant.name, band: band(row.variant) }]}
                      initial={{
                        variantId: row.variantId,
                        supplyPrice: Number(row.supplyPrice ?? 0),
                        actualHeightCm: row.actualHeightCm,
                        photos: row.listingPhotos,
                        available: row.available,
                      }}
                    />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
        <AdminPagination
          page={at.page}
          totalPages={at.pages(total)}
          total={total}
          pathname={`/outlet/${slug}/listings`}
          searchParams={search}
          noun={["listing", "listings"]}
        />
      </Panel>
    </>
  );
}
