export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { shopActivity } from "@/lib/admin/activity";
import { RecordActivity } from "@/components/admin/detail-blocks";
import { PageHeader } from "@/components/admin/page-header";

/** What this shop's team did, and what Peace Nursery did to the shop. Owners and managers. */
export default async function OutletActivityPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_profile", "update")) notFound();
  const outlet = await prisma.outlet.findUniqueOrThrow({
    where: { id: access.outlet.id },
    select: { id: true, name: true, type: true, createdAt: true },
  });
  const items = await shopActivity(outlet, {
    money: outlet.type === "PARTNER" && outletCan(access, "outlet_earnings", "read"),
    forShop: true,
    orderHref: (_order, delivery) => (delivery ? `/outlet/${slug}/orders/${delivery}` : undefined),
  });
  return (
    <>
      <PageHeader title="Activity" description="Who did what in your shop: orders, stock, prices, money and your team." />
      <RecordActivity items={items} pathname={`/outlet/${slug}/activity`} searchParams={(await props.searchParams) ?? {}} />
    </>
  );
}
