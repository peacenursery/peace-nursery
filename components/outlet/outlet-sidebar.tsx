"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, ScanLine } from "lucide-react";
import { OUTLET_NAV as SECTIONS, type OutletNavItem as Item } from "@/components/outlet/outlet-nav";
import { Sidebar, SidebarFooter, useSidebar } from "@/components/ui/sidebar";
import { WorkNav, type WorkNavSection } from "@/components/shared/work-nav";
import { SidebarBrand } from "@/components/shared/sidebar-brand";
import { cn } from "@/lib/utils";

/** The phone tab bar: the four screens used every day, the counter in the middle, then everything else. */
const TAB_PATHS = ["", "/orders", "/sales", "/listings"];

function useNav(slug: string, permissions: string[]) {
  const pathname = usePathname();
  const base = `/outlet/${slug}`;
  const allowed = new Set(permissions);
  const can = (item: Item) => !item.permission || allowed.has(item.permission);
  const isActive = (item: Item) => {
    if (item.path === "") return pathname === base;
    return [item.path, item.also].some((p) => p && (pathname === base + p || pathname.startsWith(`${base}${p}/`)));
  };
  return { base, can, isActive };
}

export function OutletSidebar({
  slug,
  permissions,
  offers,
  account,
}: {
  slug: string;
  permissions: string[];
  offers: number;
  account?: React.ReactNode;
}) {
  const { base, can, isActive } = useNav(slug, permissions);
  const sections: WorkNavSection[] = SECTIONS.map((section) => ({
    label: section.label ?? "",
    items: section.items.filter(can).map((item) => ({
      title: item.title,
      href: base + item.path,
      icon: item.icon,
      ...(item.path === "/orders" && offers > 0 ? { badge: offers, badgeLabel: "waiting" } : {}),
    })),
  })).filter((s) => s.items.length > 0);
  const active = SECTIONS.flatMap((s) => s.items).find(isActive);

  return (
    <Sidebar className="pn-sidebar border-none print:hidden">
      {/* The shop's own name is in the top bar. */}
      <SidebarBrand href={base} subtitle="Shop panel" />
      <WorkNav sections={sections} activeHref={active ? base + active.path : undefined} />
      <SidebarFooter className="p-3">{account}</SidebarFooter>
    </Sidebar>
  );
}

/**
 * One-thumb bottom navigation for the outlet team, phone only (DESIGN.md:
 * "sidebar on desktop, bottom tabs on mobile"). Labels in text as well as
 * icon; the active tab sits on a tint and goes bold, so it's never colour alone.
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
    "relative flex h-[4.25rem] w-full flex-col items-center justify-center gap-0.5 text-xs transition-colors";

  return (
    <nav
      aria-label="Shop"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-pn-ivory pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
    >
      <ul className="flex">
        {tabs.map((item) => {
          const active = isActive(item);
          return (
            <li key={item.path} className="flex-1">
              <Link
                href={base + item.path}
                aria-current={active ? "page" : undefined}
                className={cn(tabClass, active ? "font-bold text-primary" : "font-medium text-pn-neutral-700")}
              >
                {item.path === "/sales" ? (
                  <span className="-mt-7 grid size-13 place-items-center rounded-full bg-pn-marigold text-pn-charcoal shadow-pn-sm ring-4 ring-pn-ivory">
                    <ScanLine className="size-6" aria-hidden />
                  </span>
                ) : (
                  <span className={cn("relative grid h-8 w-13 place-items-center rounded-full", active && "bg-pn-green-100")}>
                    <item.icon className="size-5" strokeWidth={active ? 2.25 : 1.75} aria-hidden />
                    {item.path === "/orders" && offers > 0 && (
                      <span className="absolute -top-0.5 right-1 min-w-4.5 rounded-full bg-pn-marigold px-1 text-center text-[0.6875rem] leading-4.5 font-bold text-pn-charcoal">
                        {offers}
                      </span>
                    )}
                  </span>
                )}
                {item.title}
                {item.path === "/orders" && offers > 0 && <span className="sr-only">, {offers} waiting</span>}
              </Link>
            </li>
          );
        })}
        <li className="flex-1">
          <button type="button" onClick={() => setOpenMobile(true)} className={cn(tabClass, "font-medium text-pn-neutral-700")}>
            <span className="grid h-8 w-13 place-items-center">
              <Menu className="size-5" strokeWidth={1.75} aria-hidden />
            </span>
            More
          </button>
        </li>
      </ul>
    </nav>
  );
}
