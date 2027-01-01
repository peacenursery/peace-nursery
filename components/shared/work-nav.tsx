"use client";

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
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

export type WorkNavItem = { title: string; href: string; icon: LucideIcon; badge?: number; badgeLabel?: string };
export type WorkNavSection = { label: string; items: WorkNavItem[] };

/**
 * The grouped menu of every staff panel (admin and outlet), on forest green.
 * The current page is a filled ivory pill: shape and weight as well as colour,
 * so it never rests on colour alone. Ctrl/⌘+K searches pages and records.
 */
export function WorkNav({ sections, activeHref }: { sections: WorkNavSection[]; activeHref?: string }) {
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarContent className="gap-0 pb-4 [scrollbar-color:var(--pn-green-600)_transparent] [scrollbar-width:thin]">
      {sections.map((section) => (
        <SidebarGroup key={section.label || "first"} className="px-3 py-1">
          {section.label && <SidebarGroupLabel className="h-7 px-3 text-xs font-medium text-pn-green-200">{section.label}</SidebarGroupLabel>}
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {section.items.map((item) => {
                const active = item.href === activeHref;
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      render={<Link href={item.href} onClick={() => setOpenMobile(false)} aria-current={active ? "page" : undefined} />}
                      isActive={active}
                      tooltip={item.title}
                      className="h-10 rounded-xl px-3 text-[0.9rem] font-medium text-pn-green-100 transition-colors hover:bg-pn-green-800 hover:text-pn-neutral-0 max-md:h-11 [&_svg]:size-[1.125rem] data-active:bg-pn-ivory data-active:font-bold data-active:text-pn-green-900 data-active:hover:bg-pn-ivory data-active:hover:text-pn-green-900"
                    >
                      <item.icon aria-hidden />
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                    {item.badge ? (
                      <SidebarMenuBadge className="top-1/2! right-2 min-w-6 -translate-y-1/2 rounded-full bg-pn-marigold px-1.5 font-bold text-pn-charcoal peer-hover/menu-button:text-pn-charcoal peer-data-active/menu-button:text-pn-charcoal">
                        {item.badge}
                        {item.badgeLabel && <span className="sr-only"> {item.badgeLabel}</span>}
                      </SidebarMenuBadge>
                    ) : null}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ))}
    </SidebarContent>
  );
}
