import {
  Boxes,
  ChartColumn,
  ClipboardList,
  LayoutDashboard,
  Package,
  QrCode,
  ScanLine,
  ShoppingBag,
  Store,
  TicketPercent,
  Truck,
  Users,
  Wallet,
  History,
  LifeBuoy,
  type LucideIcon,
} from "lucide-react";

/**
 * The outlet panel's menu, in one plain module: the sidebar and phone tab bar
 * draw it, and the layout hands the pages a member may open to the command
 * palette (Ctrl/⌘+K).
 */
export type OutletNavItem = { title: string; path: string; also?: string; icon: LucideIcon; permission?: string };

/**
 * Each item names the permission it needs; the panel hides what a role
 * cannot use. Grouped the way the admin is: the day's work first, then what
 * you sell, then how the store runs.
 */
export const OUTLET_NAV: { label?: string; items: OutletNavItem[] }[] = [
  {
    items: [
      { title: "Today", path: "", icon: LayoutDashboard },
      { title: "Orders", path: "/orders", icon: ClipboardList, permission: "outlet_order:read" },
    ],
  },
  {
    label: "Catalogue",
    items: [
      // One place, two lists (product-tabs.tsx): Peace Nursery's products here, the shop's own at /products.
      { title: "Products", path: "/listings", also: "/products", icon: Package, permission: "outlet_listing:update" },
      { title: "Stock", path: "/stock", icon: Boxes, permission: "outlet_stock:update" },
      { title: "QR labels", path: "/qr", icon: QrCode, permission: "outlet_listing:update" },
      { title: "Counter", path: "/sales", icon: ShoppingBag, permission: "outlet_stock:update" },
      { title: "Coupons", path: "/coupons", icon: TicketPercent, permission: "outlet_coupon:manage" },
    ],
  },
  {
    label: "Shop",
    items: [
      { title: "Delivery areas", path: "/delivery", icon: Truck, permission: "outlet_delivery:update" },
      { title: "Shop profile", path: "/profile", icon: Store, permission: "outlet_profile:update" },
      { title: "Team", path: "/team", icon: Users, permission: "outlet_team:manage" },
      { title: "Earnings", path: "/earnings", icon: Wallet, permission: "outlet_earnings:read" },
      // Our own shops have no wallet: the same page shows them what they sold.
      { title: "Sales", path: "/earnings", icon: ChartColumn, permission: "own_shop:sales" },
      { title: "QR report", path: "/qr-report", icon: ScanLine, permission: "qr_report:read" },
      { title: "Activity", path: "/activity", icon: History, permission: "outlet_profile:update" },
      { title: "Support", path: "/support", icon: LifeBuoy },
    ],
  },
];

