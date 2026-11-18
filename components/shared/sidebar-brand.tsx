"use client";

import Image from "next/image";
import Link from "next/link";
import { SidebarHeader, useSidebar } from "@/components/ui/sidebar";

/**
 * The logo row at the top of the admin and outlet sidebars — one component so
 * the two work panels can't drift apart. The panel's own name (Admin, the
 * outlet) lives once, in the top bar; `subtitle` is only for something the
 * top bar doesn't say, like the outlet switcher.
 */
export function SidebarBrand({ href, subtitle }: { href: string; subtitle?: string }) {
  // The phone sheet stays open after a tap unless we close it.
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarHeader className="border-b border-sidebar-border px-4 py-3">
      <Link href={href} onClick={() => setOpenMobile(false)} className="flex min-h-8 items-center gap-2.5">
        <Image
          src="/assets/01_logo_mark.png"
          alt=""
          width={160}
          height={180}
          aria-hidden
          className="size-8 shrink-0 rounded-md object-contain"
        />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-semibold">Peace Nursery</span>
          {subtitle && <span className="text-xs text-muted-foreground">{subtitle}</span>}
        </span>
      </Link>
    </SidebarHeader>
  );
}
