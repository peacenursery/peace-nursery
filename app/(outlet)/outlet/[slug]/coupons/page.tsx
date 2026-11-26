export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { createOutletCoupon, getOutletCoupons, setOutletCouponStatus } from "@/lib/actions/outlet-coupons";
import { Notice, PageHeader, Panel } from "@/components/admin/page-header";
import { NewCouponForm } from "@/components/outlet/coupon-forms";
import { CouponList } from "@/components/shared/coupon-list";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { prisma } from "@/lib/prisma";
import { pageSlice } from "@/lib/validation";

/**
 * The shop's own coupons: codes it hands out that take money off its own
 * products. It funds them — each order's share comes off its wallet.
 */
export default async function OutletCouponsPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const search = (await props.searchParams) ?? {};
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_coupon", "manage")) notFound();

  if (access.outlet.type !== "PARTNER") {
    return (
      <>
        <PageHeader title="Coupons" />
        <Notice>This is a Peace Nursery outlet: it uses Peace Nursery&apos;s coupons.</Notice>
      </>
    );
  }

  const at = pageSlice(search.page, 20);
  const [coupons, total] = await Promise.all([
    getOutletCoupons(slug, { skip: at.skip, take: at.take }),
    prisma.commerceRule.count({ where: { ownerOutletId: access.outlet.id, type: "COUPON_RULE" } }),
  ]);

  return (
    <>
      <PageHeader
        title="Coupons"
        description="Discount codes for your own products, to share with your customers. You pay for the discount: it comes off your wallet on every order that uses one."
      />

      {access.outlet.status === "ACTIVE" ? (
        <Panel title="New coupon">
          <NewCouponForm
            create={createOutletCoupon.bind(null, slug)}
            spendLabel="Minimum spend on your products (₹)"
            note="Works only on your own products. Commission is charged on the price after the discount."
          />
        </Panel>
      ) : (
        <Notice>You can create coupons once your shop is live.</Notice>
      )}

      <Panel title="Your coupons" bodyClassName="p-0">
        <CouponList
          coupons={coupons}
          toggleFor={(c) => setOutletCouponStatus.bind(null, slug, { ruleId: c.id, status: c.status === "ACTIVE" ? "PAUSED" : "ACTIVE" })}
          spendSuffix=" of your products"
          emptyHint="Create one above, then give the code to your customers."
          extra={(c) =>
            c.code && (
              <Button variant="ghost" size="sm" asChild>
                <Link href={`/outlet/${slug}/coupons/${encodeURIComponent(c.code)}`}>Sales</Link>
              </Button>
            )
          }
        />
        <AdminPagination
          page={at.page}
          totalPages={at.pages(total)}
          total={total}
          pathname={`/outlet/${slug}/coupons`}
          searchParams={search}
          noun={["coupon", "coupons"]}
        />
      </Panel>
    </>
  );
}
