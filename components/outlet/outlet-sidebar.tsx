"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Boxes,
  ClipboardList,
  LayoutDashboard,
  Menu,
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
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { SidebarBrand } from "@/components/shared/sidebar-brand";
import { cn } from "@/lib/utils";

type Item = { title: string; path: string; icon: LucideIcon; permission?: string };

/**
 * Each item names the permission it needs; the panel hides what a role
 * cannot use. Grouped the way the admin is: the day's work first, then what
 * you sell, then how the store runs.
 */
const SECTIONS: { label?: string; items: Item[] }[] = [
  {
    items: [
      { title: "Today", path: "", icon: LayoutDashboard },
      { title: "Orders", path: "/orders", icon: ClipboardList, permission: "outlet_order:read" },
    ],
  },
  {
    label: "Catalogue",
    items: [
      { title: "My products", path: "/products", icon: Package, permission: "outlet_product:create" },
      { title: "Platform listings", path: "/listings", icon: Tags, permission: "outlet_listing:update" },
      { title: "Stock", path: "/stock", icon: Boxes, permission: "outlet_stock:update" },
      { title: "Coupons", path: "/coupons", icon: TicketPercent, permission: "outlet_coupon:manage" },
    ],
  },
  {
    label: "Store",
    items: [
      { title: "Delivery", path: "/delivery", icon: Truck, permission: "outlet_delivery:update" },
      { title: "Store profile", path: "/profile", icon: Store, permission: "outlet_profile:update" },
      { title: "Team", path: "/team", icon: Users, permission: "outlet_team:manage" },
      { title: "Earnings", path: "/earnings", icon: Wallet, permission: "outlet_earnings:read" },
      { title: "Support", path: "/support", icon: LifeBuoy },
    ],
  },
];

/** The phone tab bar: the four screens used every day, then everything else. */
const TAB_PATHS = ["", "/orders", "/stock", "/products"];

function useNav(slug: string, permissions: string[]) {
  const pathname = usePathname();
  const base = `/outlet/${slug}`;
  const allowed = new Set(permissions);
  const can = (item: Item) => !item.permission || allowed.has(item.permission);
  const isActive = (item: Item) => {
    const href = base + item.path;
    return item.path === "" ? pathname === base : pathname === href || pathname.startsWith(href + "/");
  };
  return { base, can, isActive };
}

export function OutletSidebar({
  slug,
  permissions,
  offers,
}: {
  slug: string;
  permissions: string[];
  offers: number;
}) {
  const { base, can, isActive } = useNav(slug, permissions);
  const { setOpenMobile } = useSidebar();

  return (
    <Sidebar>
      {/* The outlet's own name is in the top bar. */}
      <SidebarBrand href="/outlet" subtitle="Outlet panel · switch" />
      <SidebarContent>
        {SECTIONS.map((section, i) => {
          const items = section.items.filter(can);
          if (items.length === 0) return null;
          return (
            <SidebarGroup key={section.label ?? i}>
              {section.label && <SidebarGroupLabel>{section.label}</SidebarGroupLabel>}
              <SidebarGroupContent>
                <SidebarMenu>
                  {items.map((item) => (
                    <SidebarMenuItem key={item.path}>
                      <SidebarMenuButton
                        render={<Link href={base + item.path} onClick={() => setOpenMobile(false)} />}
                        isActive={isActive(item)}
                        tooltip={item.title}
                      >
                        <item.icon />
                        <span>{item.title}</span>
                      </SidebarMenuButton>
                      {item.path === "/orders" && offers > 0 && (
                        <SidebarMenuBadge className="rounded-full bg-pn-warning text-pn-charcoal peer-hover/menu-button:text-pn-charcoal peer-data-active/menu-button:text-pn-charcoal">
                          {offers}
                          <span className="sr-only"> waiting</span>
                        </SidebarMenuBadge>
                      )}
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          );
        })}
      </SidebarContent>
    </Sidebar>
  );
}

/**
 * One-thumb bottom navigation for the outlet team, phone only (DESIGN.md:
 * "sidebar on desktop, bottom tabs on mobile"). Labels in text as well as
 * icon; the active tab also gets a bar, so it's never colour alone.
 */
export function OutletTabBar({
  slug,
  permissions,
  offers,
}: {
  slug: string;
  permissions: string[];
  offers: number;
}) {
  const { base, can, isActive } = useNav(slug, permissions);
  const { setOpenMobile } = useSidebar();
  const all = SECTIONS.flatMap((s) => s.items);
  const tabs = TAB_PATHS.map((p) => all.find((i) => i.path === p)!).filter(can);
  const tabClass =
    "relative flex h-16 w-full flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium transition-colors";

  return (
    <nav
      aria-label="Outlet"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-pn-ivory pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="flex">
        {tabs.map((item) => {
          const active = isActive(item);
          return (
            <li key={item.path} className="flex-1">
              <Link
                href={base + item.path}
                aria-current={active ? "page" : undefined}
                className={cn(tabClass, active ? "text-primary" : "text-muted-foreground")}
              >
                <span className="relative">
                  <item.icon className="size-5" strokeWidth={active ? 2.25 : 1.75} aria-hidden />
                  {item.path === "/orders" && offers > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-4 rounded-full bg-pn-warning px-1 text-center text-[10px] leading-4 font-semibold text-pn-charcoal">
                      {offers}
                    </span>
                  )}
                </span>
                {item.title === "My products" ? "Products" : item.title}
                {item.path === "/orders" && offers > 0 && <span className="sr-only">, {offers} waiting</span>}
                {active && <span aria-hidden className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-primary" />}
              </Link>
            </li>
          );
        })}
        <li className="flex-1">
          <button type="button" onClick={() => setOpenMobile(true)} className={cn(tabClass, "text-muted-foreground")}>
            <Menu className="size-5" strokeWidth={1.75} aria-hidden />
            More
          </button>
        </li>
      </ul>
    </nav>
  );
}
