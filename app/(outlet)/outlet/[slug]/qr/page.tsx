export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { EmptyRow, Notice, PageHeader, Panel } from "@/components/admin/page-header";
import { QrLabels } from "@/components/outlet/qr-labels";
import { SITE_URL } from "@/lib/constants";
import { shopPriceOf, SOLD_IN_SHOP } from "@/lib/in-shop";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { prisma } from "@/lib/prisma";

/** Print the QR labels that go on this shop's shelves. */
export default async function OutletQrPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_listing", "update")) notFound();
  const [outlet, rows] = await Promise.all([
    prisma.outlet.findUniqueOrThrow({ where: { id: access.outlet.id }, select: { status: true } }),
    prisma.inventory.findMany({
      where: { ...SOLD_IN_SHOP, outlet: undefined, outletId: access.outlet.id },
      select: {
        qrCode: true,
        shopPrice: true,
        available: true,
        variant: { select: { name: true, sku: true, price: true, shopPrice: true, product: { select: { name: true, sellChannel: true } } } },
      },
      orderBy: [{ variant: { product: { name: "asc" } } }, { variant: { sortOrder: "asc" } }],
    }),
  ]);

  return (
    <>
      <PageHeader
        title="QR labels"
        description="Print a label for each plant and pot. Customers scan it to see your shop price, then pay you at the counter or pay online and collect."
      />
      {outlet.status !== "ACTIVE" && <Notice title="Your shop isn't live yet">You can print now. The codes start working once Peace Nursery opens your shop.</Notice>}
      <Panel
        title="Choose what to print"
        description="The price isn't printed, so a price change never needs a new label. Products sold online only have no QR."
        bodyClassName="p-0"
      >
        {rows.length === 0 ? (
          <EmptyRow message="Nothing to print yet" hint="Products show up here once they're approved and sold in the shop." />
        ) : (
          <QrLabels
            shop={access.outlet.name}
            items={rows.map((r) => ({
              url: `${SITE_URL}/q/${r.qrCode}`,
              path: `/q/${r.qrCode}`,
              name: r.variant.product.name,
              size: r.variant.name,
              sku: r.variant.sku,
              price: shopPriceOf(r),
              shopOnly: r.variant.product.sellChannel === "SHOP",
            }))}
          />
        )}
      </Panel>
    </>
  );
}
