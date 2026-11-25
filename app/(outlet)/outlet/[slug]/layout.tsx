import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { OutletSidebar, OutletTabBar } from "@/components/outlet/outlet-sidebar";
import { StatusPill } from "@/components/shared/status-pill";
import { WorkHeader } from "@/components/shared/work-header";
import { prisma } from "@/lib/prisma";
import { requireOutletPage } from "@/lib/outlet-guard";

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
  // A Peace Nursery outlet has no wallet or coupons of its own: those pages
  // only say so, so the menu doesn't offer them.
  const nav =
    access.outlet.type === "PARTNER"
      ? permissions
      : permissions.filter((p) => p !== "outlet_coupon:manage" && p !== "outlet_earnings:read");
  const offers = permissions.includes("outlet_order:read")
    ? await prisma.delivery.count({ where: { outletId: access.outlet.id, status: "OFFERED" } })
    : 0;

  return (
    <SidebarProvider className="pn-admin">
      <OutletSidebar slug={access.outlet.slug} permissions={nav} offers={offers} />
      <SidebarInset className="min-w-0 bg-pn-cream">
        <WorkHeader
          title={access.outlet.name}
          badge={access.outlet.status !== "ACTIVE" && <StatusPill status={access.outlet.status} />}
          external={{ href: `/store/${access.outlet.slug}`, label: "Store page" }}
        />
        {/* Bottom padding on phones clears the tab bar. */}
        <div className="flex-1 p-4 pb-24 md:p-6">
          <div className="mx-auto w-full max-w-[1200px] space-y-6">{props.children}</div>
        </div>
        <OutletTabBar slug={access.outlet.slug} permissions={nav} offers={offers} />
      </SidebarInset>
    </SidebarProvider>
  );
}
