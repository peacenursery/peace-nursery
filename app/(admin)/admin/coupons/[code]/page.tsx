export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/auth-guard";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { AdminSales } from "@/components/shared/sales-insights";

/**
 * Orders placed with one coupon code — Peace Nursery's or an outlet's shop
 * coupon alike, since both land in Order.couponCode. Keyed by the code, not
 * the rule, so a code whose rule was deleted still has its history.
 */
export default async function CouponSalesPage(props: {
  params: Promise<{ code: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermissionOrRedirect("coupon", "read");
  const { code: raw } = await props.params;
  const searchParams = (await props.searchParams) ?? {};
  let code = raw;
  try {
    code = decodeURIComponent(raw);
  } catch {}
  if (!/^[\w-]{1,64}$/.test(code)) notFound();

  const [coupon, used] = await Promise.all([
    prisma.couponCode.findFirst({
      where: { code: { equals: code, mode: "insensitive" } },
      select: { code: true, rule: { select: { id: true, name: true, status: true, ownerOutlet: { select: { name: true } } } } },
    }),
    prisma.order.findFirst({ where: { couponCode: { equals: code, mode: "insensitive" } }, select: { id: true } }),
  ]);
  // A code nobody created and no order used is not a page.
  if (!coupon && !used) notFound();

  return (
    <>
      <PageHeader
        title={coupon?.code ?? code.toUpperCase()}
        back={{ href: "/admin/coupons", label: "Coupons" }}
        description={
          coupon
            ? `${coupon.rule.name}${coupon.rule.ownerOutlet ? ` · shop coupon of ${coupon.rule.ownerOutlet.name}` : " · Peace Nursery coupon"}`
            : "This code no longer has a rule; its past orders are below."
        }
        actions={
          coupon && (
            <>
              <StatusPill status={coupon.rule.status} />
              <Button variant="outline" size="sm" asChild>
                <Link href={`/admin/rules/${coupon.rule.id}`}>Rule details</Link>
              </Button>
            </>
          )
        }
      />
      <AdminSales
        scope={{ couponCode: coupon?.code ?? code }}
        pathname={`/admin/coupons/${encodeURIComponent(coupon?.code ?? code)}`}
        searchParams={searchParams}
        coupon
      />
    </>
  );
}
