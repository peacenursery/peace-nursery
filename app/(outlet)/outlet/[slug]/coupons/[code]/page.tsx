export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { PageHeader } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { OutletSales } from "@/components/shared/sales-insights";

/**
 * Orders that used one of this shop's own coupons, and what the shop paid
 * for them. Only its own codes resolve here, and only its own lines count.
 */
export default async function OutletCouponSalesPage(props: {
  params: Promise<{ slug: string; code: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug, code: raw } = await props.params;
  const searchParams = (await props.searchParams) ?? {};
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_coupon", "manage")) notFound();
  let code = raw;
  try {
    code = decodeURIComponent(raw);
  } catch {}
  if (!/^[\w-]{1,64}$/.test(code)) notFound();

  const coupon = await prisma.couponCode.findFirst({
    where: { code: { equals: code, mode: "insensitive" }, rule: { ownerOutletId: access.outlet.id, type: "COUPON_RULE" } },
    select: { code: true, rule: { select: { status: true } } },
  });
  if (!coupon) notFound();

  return (
    <>
      <PageHeader
        title={coupon.code}
        back={{ href: `/outlet/${slug}/coupons`, label: "Coupons" }}
        description="Orders that used this code, counting only the lines you fulfilled. The discount shown is what this code cost you."
        actions={<StatusPill status={coupon.rule.status} />}
      />
      <OutletSales
        access={access}
        scope={{ couponCode: coupon.code }}
        pathname={`/outlet/${slug}/coupons/${encodeURIComponent(coupon.code)}`}
        searchParams={searchParams}
        coupon
      />
    </>
  );
}
