import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar"
import { AdminSidebar } from "@/components/admin/admin-sidebar"
import { WORK_SHEET, WorkHeader } from "@/components/shared/work-header"
import { requireAdminOrRedirect } from "@/lib/auth-guard"
import { auth } from "@/lib/auth"
import { ADMIN_NAV } from "@/components/admin/admin-nav"
import { adminQueues } from "@/lib/ops-metrics"

/**
 * The admin shell: the menu sits on the cream canvas and the work on one
 * inset ivory sheet (DESIGN.md, staff surfaces). `pn-admin` keeps display
 * type off admin UI; `pn-work` carries the shared table and form styling.
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  // Server-side role check. proxy.ts only confirms the visitor is signed
  // in; this is the layer that genuinely blocks a signed-in non-admin from
  // rendering anything under /admin.
  await requireAdminOrRedirect()

  const [session, q] = await Promise.all([auth(), adminQueues()])
  const user = session?.user
  // A number beside each menu item that has something waiting.
  const badges: Record<string, number> = {
    "/admin/approvals": q.approvals,
    "/admin/deliveries": q.onHold,
    "/admin/returns": q.returns,
    "/admin/support": q.tickets,
    "/admin/finance": q.withdrawals,
  }

  return (
    <SidebarProvider className="pn-admin pn-work [--sidebar:var(--pn-cream)]">
      <AdminSidebar badges={badges} />
      <SidebarInset className={WORK_SHEET}>
        {/* Staff bounce between the admin and the storefront constantly. */}
        <WorkHeader
          title="Admin"
          external={{ href: "/", label: "View shop" }}
          user={user ? { name: user.name, email: user.email, image: user.image, role: "Peace Nursery staff" } : null}
          palette={{ pages: ADMIN_NAV.flatMap((s) => s.items.map((i) => ({ title: i.title, href: i.href, group: s.label }))) }}
        />
        <div className="flex-1 p-4 md:p-8">
          <div className="mx-auto w-full max-w-[1400px] space-y-6">{children}</div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
