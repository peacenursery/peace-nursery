"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Boxes,
  ClipboardList,
  LayoutDashboard,
  Package,
  Store,
  Tags,
  TicketPercent,
  Truck,
  Users,
  Wallet,
  LifeBuoy,
  type LucideIcon,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

type Item = { title: string; path: string; icon: LucideIcon; permission?: string };

/** Each item names the permission it needs; the panel hides what a role cannot use. */
const ITEMS: Item[] = [
  { title: "Today", path: "", icon: LayoutDashboard },
  { title: "Orders", path: "/orders", icon: ClipboardList, permission: "outlet_order:read" },
  { title: "My products", path: "/products", icon: Package, permission: "outlet_product:create" },
  { title: "Platform listings", path: "/listings", icon: Tags, permission: "outlet_listing:update" },
  { title: "Stock", path: "/stock", icon: Boxes, permission: "outlet_stock:update" },
  { title: "Delivery", path: "/delivery", icon: Truck, permission: "outlet_delivery:update" },
  { title: "Store profile", path: "/profile", icon: Store, permission: "outlet_profile:update" },
  { title: "Team", path: "/team", icon: Users, permission: "outlet_team:manage" },
  { title: "Coupons", path: "/coupons", icon: TicketPercent, permission: "outlet_coupon:manage" },
  { title: "Earnings", path: "/earnings", icon: Wallet, permission: "outlet_earnings:read" },
  { title: "Support", path: "/support", icon: LifeBuoy },
];

export function OutletSidebar({
  slug,
  name,
  permissions,
}: {
  slug: string;
  name: string;
  permissions: string[];
}) {
  const pathname = usePathname();
  const base = `/outlet/${slug}`;
  const allowed = new Set(permissions);

  return (
    <Sidebar>
      <SidebarHeader className="border-b border-sidebar-border px-4 py-3">
        <Link href="/outlet" className="flex items-center gap-2.5">
          <Image
            src="/assets/01_logo_mark.png"
            alt=""
            width={160}
            height={180}
            aria-hidden
            className="size-8 shrink-0 rounded-md object-contain"
          />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-semibold">{name}</span>
            <span className="text-xs text-muted-foreground">Outlet panel · switch</span>
          </span>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {ITEMS.filter((item) => !item.permission || allowed.has(item.permission)).map((item) => {
                const href = base + item.path;
                const active =
                  item.path === "" ? pathname === base : pathname === href || pathname.startsWith(href + "/");
                return (
                  <SidebarMenuItem key={item.path}>
                    <SidebarMenuButton render={<Link href={href} />} isActive={active} tooltip={item.title}>
                      <item.icon />
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
