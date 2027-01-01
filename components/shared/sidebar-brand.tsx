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
    <SidebarHeader className="px-4 pt-4 pb-3">
      <Link
        href={href}
        onClick={() => setOpenMobile(false)}
        className="flex min-h-11 flex-col items-start gap-1 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-pn-marigold"
      >
        <Image
          src="/assets/logo-reverse.png"
          alt="Peace Nursery"
          width={2400}
          height={1266}
          sizes="120px"
          className="h-14 w-auto"
        />
        {subtitle && <span className="max-w-full truncate text-[0.8125rem] text-pn-green-200">{subtitle}</span>}
      </Link>
    </SidebarHeader>
  );
}
