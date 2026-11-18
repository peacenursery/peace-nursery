export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { getOutletCoupons } from "@/lib/actions/outlet-coupons";
import { EmptyRow, Notice, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { CouponStatusButton, NewCouponForm } from "@/components/outlet/coupon-forms";

const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/**
 * The shop's own coupons: codes it hands out that take money off its own
 * products. It funds them — each order's share comes off its wallet.
 */
export default async function OutletCouponsPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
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

  const coupons = await getOutletCoupons(slug);

  return (
    <>
      <PageHeader
        title="Coupons"
        description="Discount codes for your own products, to share with your customers. You pay for the discount: it comes off your wallet on every order that uses one."
      />

      {access.outlet.status === "ACTIVE" ? (
        <Panel title="New coupon">
          <NewCouponForm slug={slug} />
        </Panel>
      ) : (
        <Notice>You can create coupons once your shop is live.</Notice>
      )}

      <Panel title="Your coupons" bodyClassName="p-0">
        {coupons.length === 0 ? (
          <EmptyRow message="No coupons yet" hint="Create one above, then give the code to your customers." />
        ) : (
          <ul className="divide-y text-sm">
            {coupons.map((c) => {
              const off = c.action.type === "PERCENT_DISCOUNT" ? `${c.action.value}% off` : `${rupees(c.action.value)} off`;
              const min = c.conditions.rules?.[0]?.value;
              const expired = c.endAt && c.endAt < new Date();
              return (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div className="min-w-0">
                    <p>
                      <span className="font-mono font-semibold">{c.code}</span> · {off}
                      {c.maximumDiscount && <span className="text-muted-foreground"> up to {rupees(c.maximumDiscount)}</span>}
                      {min ? <span className="text-muted-foreground"> · on {rupees(min / 100)}+ of your products</span> : null}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Used {c.usedCount}
                      {c.usageLimit ? ` of ${c.usageLimit}` : ""} times · {c.perUserLimit ?? "unlimited"} per customer · discount
                      given {rupees(c.discountGiven)}
                      {c.endAt && ` · ${expired ? "ended" : "ends"} ${date.format(c.endAt)}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusPill status={expired ? "EXPIRED" : c.status} />
                    {!expired && <CouponStatusButton slug={slug} ruleId={c.id} active={c.status === "ACTIVE"} />}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}
