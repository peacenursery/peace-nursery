"use client"

import { usePathname } from "next/navigation"
import { ADMIN_NAV as navSections } from "@/components/admin/admin-nav"
import { Sidebar } from "@/components/ui/sidebar"
import { SidebarBrand } from "@/components/shared/sidebar-brand"
import { WorkNav } from "@/components/shared/work-nav"


export function AdminSidebar() {
  const pathname = usePathname()
  // The longest matching href wins. The simulator is a sub-page of Rules
  // (its header button and back link), so it lights Rules.
  const activeHref = navSections
    .flatMap((s) => s.items.map((i) => i.href))
    .filter((h) => pathname === h || (h !== "/admin" && pathname.startsWith(h + "/")))
    .sort((a, b) => b.length - a.length)[0]

  return (
    <Sidebar variant="inset" className="border-none">
      <SidebarBrand href="/admin" subtitle="Admin" />
      <WorkNav sections={navSections} activeHref={activeHref} />
    </Sidebar>
  )
}
