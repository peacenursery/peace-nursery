"use client"

import Image from "next/image"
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
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from "@/components/ui/sidebar"
import { SUPPORT_CHAT_ENABLED } from "@/lib/constants"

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
      { title: "Approvals", href: "/admin/approvals", icon: ClipboardCheck },
    ],
  },
  {
    label: "COMMERCE",
    items: [
      { title: "Orders", href: "/admin/orders", icon: ShoppingBag },
      { title: "Deliveries", href: "/admin/deliveries", icon: Truck },
      { title: "Rules & coupons", href: "/admin/rules", icon: Scale },
      { title: "Gift cards", href: "/admin/gift-cards", icon: Gift },
      { title: "Simulator", href: "/admin/rules/simulate", icon: FlaskConical },
    ],
  },
  {
    label: "NETWORK",
    items: [
      { title: "Outlets", href: "/admin/outlets", icon: MapPin },
      { title: "Stock", href: "/admin/stock", icon: Warehouse },
      { title: "Markets", href: "/admin/markets", icon: Tags },
    ],
  },
  {
    label: "CUSTOMERS",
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
    label: "CONTENT",
    items: [
      { title: "Content", href: "/admin/content", icon: FileText },
    ],
  },
  {
    label: "ANALYTICS",
    items: [
      { title: "Analytics", href: "/admin/analytics", icon: BarChart3 },
      { title: "Finance", href: "/admin/finance", icon: Wallet },
    ],
  },
  {
    label: "SETTINGS",
    items: [
      { title: "Settings", href: "/admin/settings", icon: Settings },
      { title: "Audit log", href: "/admin/audit", icon: ScrollText },
    ],
  },
]

export function AdminSidebar() {
  const pathname = usePathname()

  return (
    <Sidebar>
      <SidebarHeader className="border-b border-sidebar-border px-4 py-3">
        {/* Links back to the shop. Staff open the storefront constantly and
            the only way out of /admin was the browser's address bar. */}
        <Link href="/" className="flex items-center gap-2.5">
          <Image
            src="/assets/01_logo_mark.png"
            alt=""
            width={160}
            height={180}
            aria-hidden
            className="size-8 shrink-0 rounded-md object-contain"
          />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-semibold">
              Peace Nursery
            </span>
            <span className="text-xs text-muted-foreground">
              Admin · view shop
            </span>
          </span>
        </Link>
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
