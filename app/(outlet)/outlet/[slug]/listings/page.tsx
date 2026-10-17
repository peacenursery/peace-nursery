export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/admin/status-pill";
import { ListingForm } from "@/components/outlet/listing-form";

const LISTING_LABELS: Record<string, string> = {
  PENDING: "In review",
  APPROVED: "Approved",
  REJECTED: "Not approved",
  PAUSED: "Paused",
};

export default async function OutletListingsPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_listing", "update")) notFound();
  const outletId = access.outlet.id;

  const [listings, catalogue] = await Promise.all([
    prisma.inventory.findMany({
      where: { outletId, variant: { product: { kind: "PLATFORM" } } },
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
      orderBy: { updatedAt: "desc" },
    }),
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

      <Panel title="List another product" bodyClassName="p-5">
        {catalogue.length === 0 ? (
          <p className="text-sm text-muted-foreground">You already list everything in the catalogue.</p>
        ) : (
          <ListingForm
            slug={slug}
            choices={catalogue.map((v) => ({
              id: v.id,
              label: `${v.product.name} — ${v.name}`,
              band: band(v),
            }))}
          />
        )}
      </Panel>

      <Panel title="Your listings" bodyClassName="p-0">
        {listings.length === 0 ? (
          <EmptyRow message="Nothing listed yet" hint="Pick a catalogue product above." />
        ) : (
          <ul className="divide-y">
            {listings.map((row) => (
              <li key={row.id} className="space-y-3 p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">
                    {row.variant.product.name} — {row.variant.name}
                  </p>
                  <StatusPill status={row.listingStatus} label={LISTING_LABELS[row.listingStatus]} />
                </div>
                {row.listingStatus === "REJECTED" && row.reviewNote && (
                  <p className="text-sm text-muted-foreground">Catalogue team: {row.reviewNote}</p>
                )}
                <details>
                  <summary className="cursor-pointer text-sm text-primary">Change terms</summary>
                  <div className="mt-3">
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
      </Panel>
    </>
  );
}
