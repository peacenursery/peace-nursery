"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bike, Check, ChevronsUpDown, Leaf, ShieldCheck, Store } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { Panel } from "@/lib/panels";

export const PANEL_ICONS = { shop: Leaf, admin: ShieldCheck, outlet: Store, rider: Bike };

/** Who is signed in, and everywhere else that login works: one tap to change panel. */
export function PanelSwitcher({ panels, dark = false, children }: { panels: Panel[]; dark?: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Switch panel"
        title="Switch panel"
        className={cn(
          "flex min-h-11 min-w-0 items-center gap-2.5 rounded-xl py-1 pr-2 pl-1 outline-none focus-visible:ring-3",
          dark
            ? "flex-1 text-pn-neutral-0 hover:bg-pn-green-700 focus-visible:ring-pn-marigold data-[popup-open]:bg-pn-green-700"
            : "ml-1 hover:bg-pn-sage-100 focus-visible:ring-primary/20 data-[popup-open]:bg-pn-sage-100"
        )}
      >
        {children}
        <ChevronsUpDown className={cn("size-4 shrink-0", dark ? "text-pn-green-200" : "text-pn-neutral-650")} aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 p-1.5">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Switch panel</DropdownMenuLabel>
          {panels.map((p) => {
            const Icon = PANEL_ICONS[p.kind];
            const here = p.href !== "/" && (pathname === p.href || pathname.startsWith(`${p.href}/`));
            return (
              <DropdownMenuItem
                key={p.href}
                className="min-h-12 gap-3 rounded-lg px-2.5"
                render={<Link href={p.href} aria-current={here ? "true" : undefined} />}
              >
                <Icon className="size-5 text-pn-green-700" aria-hidden />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate font-semibold">{p.label}</span>
                  <span className="block truncate text-xs text-pn-neutral-650">{p.detail}</span>
                </span>
                {here && <Check className="size-4" aria-hidden />}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
