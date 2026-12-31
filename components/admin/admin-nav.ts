import type { LucideIcon } from "lucide-react"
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
  History,
  RotateCcw,
  LifeBuoy,
  Truck,
  Wallet,
  Bike,
  QrCode,
  ShieldCheck,
} from "lucide-react"
import { SUPPORT_CHAT_ENABLED } from "@/lib/constants"

/**
 * The admin menu, in one plain module: the sidebar draws it and the layout
 * hands its titles and links to the command palette (Ctrl/⌘+K), so a page
 * added here is findable in both places at once.
 */
export type AdminNavSection = { label: string; items: Array<{ title: string; href: string; icon: LucideIcon }> }

export const ADMIN_NAV: AdminNavSection[] = [
  {
    label: "Main",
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
      { title: "Delivery people", href: "/admin/riders", icon: Bike },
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
      { title: "In-shop QR", href: "/admin/in-shop", icon: QrCode },
      { title: "Finance", href: "/admin/finance", icon: Wallet },
    ],
  },
  {
    label: "Site",
    items: [
      { title: "Content", href: "/admin/content", icon: FileText },
      { title: "Team and access", href: "/admin/team", icon: ShieldCheck },
      { title: "Settings", href: "/admin/settings", icon: Settings },
      { title: "Activity", href: "/admin/audit", icon: History },
    ],
  },
]
