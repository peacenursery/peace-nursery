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
  FlaskConical,
  Warehouse,
  MapPin,
  Users,
  Settings,
  Zap,
  Star,
  FileText,
  BarChart3,
  ScrollText,
  RotateCcw,
  LifeBuoy,
} from "lucide-react"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from "@/components/ui/sidebar"

const navSections = [
  {
    items: [
      { title: "Dashboard", href: "/admin", icon: LayoutDashboard },
    ],
  },
  {
    label: "CATALOGUE",
    items: [
      { title: "Products", href: "/admin/products", icon: Package },
      { title: "Categories", href: "/admin/categories", icon: FolderTree },
    ],
  },
  {
    label: "COMMERCE",
    items: [
      { title: "Orders", href: "/admin/orders", icon: ShoppingBag },
      { title: "Quick Ops", href: "/admin/quick", icon: Zap },
      { title: "Rules & Coupons", href: "/admin/rules", icon: Scale },
      { title: "Gift Cards", href: "/admin/gift-cards", icon: Gift },
      { title: "Simulator", href: "/admin/rules/simulate", icon: FlaskConical },
    ],
  },
  {
    label: "INVENTORY",
    items: [
      { title: "Stock", href: "/admin/stock", icon: Warehouse },
      { title: "Locations", href: "/admin/locations", icon: MapPin },
    ],
  },
  {
    label: "CUSTOMERS",
    items: [
      { title: "Customers", href: "/admin/customers", icon: Users },
      { title: "Reviews", href: "/admin/reviews", icon: Star },
      { title: "Returns", href: "/admin/returns", icon: RotateCcw },
      { title: "Support", href: "/admin/support", icon: LifeBuoy },
    ],
  },
  {
    label: "CONTENT",
    items: [
      { title: "Content", href: "/admin/content", icon: FileText },
    ],
  },
  {
    label: "ANALYTICS",
    items: [
      { title: "Analytics", href: "/admin/analytics", icon: BarChart3 },
    ],
  },
  {
    label: "SETTINGS",
    items: [
      { title: "Settings", href: "/admin/settings", icon: Settings },
      { title: "Audit Log", href: "/admin/audit", icon: ScrollText },
    ],
  },
]

export function AdminSidebar() {
  const pathname = usePathname()

  return (
    <Sidebar>
      <SidebarHeader className="border-b border-sidebar-border px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground font-display font-bold text-sm">
            PN
          </div>
          <div className="flex flex-col">
            <span className="font-display text-sm font-semibold">Peace Nursery</span>
            <span className="text-xs text-muted-foreground">Admin Panel</span>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        {navSections.map((section, i) => (
          <SidebarGroup key={section.label ?? i}>
            {section.label && <SidebarGroupLabel>{section.label}</SidebarGroupLabel>}
            <SidebarGroupContent>
              <SidebarMenu>
                {section.items.map((item) => (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      render={<Link href={item.href} />}
                      isActive={
                        item.href === "/admin"
                          ? pathname === "/admin"
                          : pathname === item.href || pathname.startsWith(item.href + "/")
                      }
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
