import {
  SidebarProvider,
  SidebarInset,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { AdminSidebar } from "@/components/admin/admin-sidebar"
import { Separator } from "@/components/ui/separator"
import { requireAdminOrRedirect } from "@/lib/auth-guard"

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  // Server-side role check. proxy.ts only confirms the visitor is signed
  // in; this is the layer that genuinely blocks a signed-in non-admin from
  // rendering anything under /admin.
  await requireAdminOrRedirect()

  // `pn-admin` opts the whole admin subtree out of the global Fraunces heading
  // rule — Guide §3 keeps display type off admin UI.
  return (
    <SidebarProvider className="pn-admin">
      <AdminSidebar />
      <SidebarInset>
        <header className="flex h-14 items-center gap-2 border-b px-4">
          <SidebarTrigger />
          <Separator orientation="vertical" className="h-6" />
          <h1 className="text-lg font-semibold">
            Peace Nursery Admin
          </h1>
        </header>
        <div className="flex-1 p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  )
}
