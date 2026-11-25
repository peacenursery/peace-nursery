"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  LayoutDashboard,
  Package,
  FolderTree,
  ShoppingBag,
  Gift,
  Scale,
  Warehouse,
  MapPin,
  Users,
  Settings,
  Tags,
  ClipboardCheck,
  Star,
  FileText,
  BarChart3,
  ScrollText,
  RotateCcw,
  LifeBuoy,
  Truck,
  Wallet,
} from "lucide-react"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar"
import { SidebarBrand } from "@/components/shared/sidebar-brand"
import { SUPPORT_CHAT_ENABLED } from "@/lib/constants"

const navSections = [
  {
    items: [
      { title: "Dashboard", href: "/admin", icon: LayoutDashboard },
    ],
  },
  {
    label: "Catalogue",
    items: [
      { title: "Products", href: "/admin/products", icon: Package },
      { title: "Categories", href: "/admin/categories", icon: FolderTree },
      { title: "Approvals", href: "/admin/approvals", icon: ClipboardCheck },
    ],
  },
  {
    label: "Commerce",
    items: [
      { title: "Orders", href: "/admin/orders", icon: ShoppingBag },
      { title: "Deliveries", href: "/admin/deliveries", icon: Truck },
      { title: "Coupons & gift cards", href: "/admin/coupons", icon: Gift },
      { title: "Pricing rules", href: "/admin/rules", icon: Scale },
    ],
  },
  {
    label: "Network",
    items: [
      { title: "Outlets", href: "/admin/outlets", icon: MapPin },
      { title: "Stock", href: "/admin/stock", icon: Warehouse },
      { title: "Markets", href: "/admin/markets", icon: Tags },
    ],
  },
  {
    label: "Customers",
    items: [
      { title: "Customers", href: "/admin/customers", icon: Users },
      { title: "Reviews", href: "/admin/reviews", icon: Star },
      { title: "Complaints", href: "/admin/returns", icon: RotateCcw },
      ...(SUPPORT_CHAT_ENABLED
        ? [{ title: "Support", href: "/admin/support", icon: LifeBuoy }]
        : []),
    ],
  },
  {
    label: "Insights",
    items: [
      { title: "Analytics", href: "/admin/analytics", icon: BarChart3 },
      { title: "Finance", href: "/admin/finance", icon: Wallet },
    ],
  },
  {
    label: "Site",
    items: [
      { title: "Content", href: "/admin/content", icon: FileText },
      { title: "Settings", href: "/admin/settings", icon: Settings },
      { title: "Audit log", href: "/admin/audit", icon: ScrollText },
    ],
  },
]

export function AdminSidebar() {
  const pathname = usePathname()
  // The phone sheet stays open after a tap unless we close it.
  const { setOpenMobile } = useSidebar()
  // The longest matching href wins. The simulator is a sub-page of Rules
  // (its header button and back link), so it lights Rules.
  const activeHref = navSections
    .flatMap((s) => s.items.map((i) => i.href))
    .filter((h) => pathname === h || (h !== "/admin" && pathname.startsWith(h + "/")))
    .sort((a, b) => b.length - a.length)[0]

  return (
    <Sidebar>
      <SidebarBrand href="/admin" />
      <SidebarContent>
        {navSections.map((section, i) => (
          <SidebarGroup key={section.label ?? i}>
            {section.label && <SidebarGroupLabel>{section.label}</SidebarGroupLabel>}
            <SidebarGroupContent>
              <SidebarMenu>
                {section.items.map((item) => (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      render={<Link href={item.href} onClick={() => setOpenMobile(false)} />}
                      isActive={item.href === activeHref}
                      tooltip={item.title}
                    >
                      <item.icon />
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
            {!section.label && <SidebarSeparator />}
          </SidebarGroup>
        ))}
      </SidebarContent>
    </Sidebar>
  )
}
