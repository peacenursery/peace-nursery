"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Search, X, type LucideIcon } from "lucide-react";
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
import { cn } from "@/lib/utils";

export type WorkNavItem = { title: string; href: string; icon: LucideIcon; badge?: number; badgeLabel?: string };
export type WorkNavSection = { label: string; items: WorkNavItem[] };

/**
 * The grouped menu of every staff panel (admin and outlet): a search field
 * that narrows the menu as you type (Ctrl/⌘+K opens the full search), sentence-case
 * groups, and the current page as a filled green pill — shape and weight as
 * well as colour, so it never rests on colour alone.
 */
export function WorkNav({ sections, activeHref }: { sections: WorkNavSection[]; activeHref?: string }) {
  const { setOpenMobile } = useSidebar();
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const q = query.trim().toLowerCase();
  const shown = sections
    .map((s) => ({ ...s, items: q ? s.items.filter((i) => i.title.toLowerCase().includes(q)) : s.items }))
    .filter((s) => s.items.length > 0);

  return (
    <SidebarContent className="gap-0 pb-4">
      <div className="px-3 pt-1 pb-2">
        <label className="relative block">
          <span className="sr-only">Filter the menu</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-pn-neutral-650" aria-hidden />
          <input
            ref={input}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setQuery("");
              // Enter opens the first match.
              if (e.key === "Enter" && shown[0]?.items[0]) {
                (document.querySelector<HTMLAnchorElement>("[data-work-nav-first]") ?? null)?.click();
              }
            }}
            placeholder="Filter menu"
            className="h-10 w-full rounded-xl border border-pn-neutral-300 bg-pn-ivory pr-14 pl-9 text-sm outline-none placeholder:text-pn-neutral-650 focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/15 [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-pn-neutral-650 hover:bg-pn-sage-100 hover:text-foreground"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </label>
      </div>

      {shown.length === 0 && <p className="px-5 py-3 text-sm text-muted-foreground">Nothing in the menu matches “{query}”.</p>}

      {shown.map((section, si) => (
        <SidebarGroup key={section.label} className="py-1.5">
          <SidebarGroupLabel className="h-7 px-3 text-xs font-medium text-pn-neutral-650">{section.label}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {section.items.map((item, ii) => {
                const active = item.href === activeHref;
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      render={
                        <Link
                          href={item.href}
                          onClick={() => {
                            setOpenMobile(false);
                            setQuery("");
                          }}
                          {...(si === 0 && ii === 0 ? { "data-work-nav-first": "" } : {})}
                        />
                      }
                      isActive={active}
                      tooltip={item.title}
                      className={cn(
                        "h-10 rounded-xl px-3 text-[0.9rem] text-pn-neutral-800 transition-colors hover:bg-pn-sage-100 hover:text-foreground [&_svg]:size-[1.125rem] [&_svg]:text-pn-neutral-650",
                        "data-active:bg-primary data-active:font-semibold data-active:text-primary-foreground data-active:shadow-pn-sm data-active:hover:bg-primary data-active:hover:text-primary-foreground data-active:[&_svg]:text-primary-foreground"
                      )}
                    >
                      <item.icon aria-hidden />
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                    {item.badge ? (
                      <SidebarMenuBadge
                        className={cn(
                          "top-2.5 rounded-full px-1.5 font-semibold",
                          active ? "bg-pn-ivory text-primary" : "bg-pn-marigold text-pn-charcoal"
                        )}
                      >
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
