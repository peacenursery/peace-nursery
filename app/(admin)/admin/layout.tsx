import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar"
import { AdminSidebar } from "@/components/admin/admin-sidebar"
import { WorkHeader } from "@/components/shared/work-header"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { requireAdminOrRedirect } from "@/lib/auth-guard"
import { auth } from "@/lib/auth"

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  // Server-side role check. proxy.ts only confirms the visitor is signed
  // in; this is the layer that genuinely blocks a signed-in non-admin from
  // rendering anything under /admin.
  await requireAdminOrRedirect()

  const session = await auth()
  const user = session?.user

  // `pn-admin` opts the whole admin subtree out of the global Fraunces heading
  // rule — Guide §3 keeps display type off admin UI.
  return (
    <SidebarProvider className="pn-admin">
      <AdminSidebar />
      <SidebarInset className="min-w-0 bg-pn-cream">
        {/* Staff bounce between the admin and the storefront constantly. */}
        <WorkHeader title="Admin" external={{ href: "/", label: "View shop" }}>
          {user && (
            <span className="mr-1 flex items-center gap-2">
              <Avatar size="sm">
                {user.image && <AvatarImage src={user.image} alt="" aria-hidden />}
                <AvatarFallback>{user.name?.charAt(0)?.toUpperCase() ?? "A"}</AvatarFallback>
              </Avatar>
              <span className="hidden text-sm text-muted-foreground lg:inline">
                {user.name ?? user.email}
              </span>
            </span>
          )}
        </WorkHeader>

        <div className="flex-1 p-4 md:p-6">
          <div className="mx-auto w-full max-w-[1400px] space-y-6">{children}</div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
