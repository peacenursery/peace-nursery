import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { OutletSidebar, OutletTabBar } from "@/components/outlet/outlet-sidebar";
import { StatusPill } from "@/components/shared/status-pill";
import { WorkAccount, WorkHeader } from "@/components/shared/work-header";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { auth } from "@/lib/auth";
import { OUTLET_NAV } from "@/components/outlet/outlet-nav";
import { Notice } from "@/components/admin/page-header";
import { TakingOrdersSwitch } from "@/components/outlet/taking-orders-switch";
import { Eye, Store } from "lucide-react";
import Link from "next/link";

/**
 * The outlet panel shell: the same quiet staff-tool frame as the admin
 * (Guide §25), on a phone-first page. Membership is checked here for every
 * page under /outlet/[slug]; each action checks its own permission again.
 *
 * Orders waiting to be accepted are counted here so the badge follows the
 * team around the panel — an offer has a deadline.
 */
export default async function OutletLayout(props: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await props.params;
  const access = await requireOutletPage(slug);
  const permissions = [...access.permissions];
  // Whoever may see the shop's money may see what its QRs sold.
  if (permissions.includes("outlet_earnings:read")) permissions.push("qr_report:read");
  // A Peace Nursery outlet has no coupons or wallet of its own: the menu
  // leaves the first out and shows its sales in place of the second.
  const nav =
    access.outlet.type === "PARTNER"
      ? permissions
      : permissions.filter((p) => p !== "outlet_coupon:manage").map((p) => (p === "outlet_earnings:read" ? "own_shop:sales" : p));
  const user = (await auth())?.user;
  const [offers, paused] = await Promise.all([
    permissions.includes("outlet_order:read") ? prisma.delivery.count({ where: { outletId: access.outlet.id, status: "OFFERED" } }) : 0,
    prisma.outlet.findUnique({ where: { id: access.outlet.id }, select: { pausedUntil: true } }),
  ]);

  return (
    <SidebarProvider className="pn-admin pn-work">
      <OutletSidebar
        slug={access.outlet.slug}
        permissions={nav}
        offers={offers}
        account={user && <WorkAccount dark user={{ name: user.name, email: user.email, image: user.image, role: access.viewer ? "Peace Nursery staff (viewing)" : access.outlet.name }} />}
      />
      <SidebarInset className="min-w-0">
        <WorkHeader
          title={access.outlet.name}
          badge={access.outlet.status !== "ACTIVE" && <StatusPill status={access.outlet.status} />}
          external={{ href: `/store/${access.outlet.slug}`, label: "Shop page" }}
          user={user}
          palette={{
            outlet: access.outlet.slug,
            pages: OUTLET_NAV.flatMap((s) =>
              s.items
                .filter((i) => !i.permission || nav.includes(i.permission))
                .map((i) => ({ title: i.title, href: `/outlet/${access.outlet.slug}${i.path}`, group: s.label ?? "Today" }))
            ),
          }}
        >
          <span className="hidden items-center gap-2 text-sm font-semibold lg:inline-flex">
            <Store className="size-4 text-pn-green-700" aria-hidden />
            {access.outlet.name}
          </span>
          {access.outlet.status === "ACTIVE" && outletCan(access, "outlet_delivery", "update") && (
            <TakingOrdersSwitch slug={access.outlet.slug} pausedUntil={paused?.pausedUntil && paused.pausedUntil > new Date() ? paused.pausedUntil : null} />
          )}
        </WorkHeader>
        {/* Bottom padding on phones clears the tab bar. */}
        <div className="flex-1 p-4 pt-2 pb-28 md:px-8 md:pt-3 md:pb-10">
          <div className="mx-auto w-full max-w-[1400px] space-y-6">
            {access.viewer && (
              <Notice tone="info" icon={Eye} title="You're viewing this shop as Peace Nursery staff.">
                Read-only: you see what its owner sees, but nothing you try here is saved.{" "}
                <Link href={`/admin/outlets/${access.outlet.id}`} className="font-medium underline underline-offset-2">
                  Back to the admin
                </Link>
              </Notice>
            )}
            {props.children}
          </div>
        </div>
        <OutletTabBar slug={access.outlet.slug} permissions={nav} offers={offers} />
      </SidebarInset>
    </SidebarProvider>
  );
}
