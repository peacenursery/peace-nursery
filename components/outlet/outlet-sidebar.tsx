"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { OUTLET_NAV as SECTIONS, type OutletNavItem as Item } from "@/components/outlet/outlet-nav";
import { Sidebar, useSidebar } from "@/components/ui/sidebar";
import { WorkNav, type WorkNavSection } from "@/components/shared/work-nav";
import { SidebarBrand } from "@/components/shared/sidebar-brand";
import { cn } from "@/lib/utils";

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
  const sections: WorkNavSection[] = SECTIONS.map((section) => ({
    label: section.label ?? "Today",
    items: section.items.filter(can).map((item) => ({
      title: item.title,
      href: base + item.path,
      icon: item.icon,
      ...(item.path === "/orders" && offers > 0 ? { badge: offers, badgeLabel: "waiting" } : {}),
    })),
  })).filter((s) => s.items.length > 0);
  const active = SECTIONS.flatMap((s) => s.items).find(isActive);

  return (
    <Sidebar variant="inset" className="border-none">
      {/* The outlet's own name is in the top bar. */}
      <SidebarBrand href="/outlet" subtitle="Outlet panel · switch" />
      <WorkNav sections={sections} activeHref={active ? base + active.path : undefined} />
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
