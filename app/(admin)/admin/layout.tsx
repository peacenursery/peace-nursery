import Link from "next/link"
import { ExternalLink } from "lucide-react"
import {
  SidebarProvider,
  SidebarInset,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { AdminSidebar } from "@/components/admin/admin-sidebar"
import { Separator } from "@/components/ui/separator"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { requireAdminOrRedirect } from "@/lib/auth-guard"
import { auth, signOut } from "@/lib/auth"

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  // Server-side role check. proxy.ts only confirms the visitor is signed
  // in; this is the layer that genuinely blocks a signed-in non-admin from
  // rendering anything under /admin.
  await requireAdminOrRedirect()

  const session = await auth()

  // `pn-admin` opts the whole admin subtree out of the global Fraunces heading
  // rule — Guide §3 keeps display type off admin UI.
  return (
    <SidebarProvider className="pn-admin">
      <AdminSidebar />
      <SidebarInset className="bg-pn-cream">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-pn-cream/95 px-4 backdrop-blur-sm">
          <SidebarTrigger />
          <Separator orientation="vertical" className="h-6" />
          <p className="text-sm font-semibold">Peace Nursery Admin</p>

          <div className="ml-auto flex items-center gap-2">
            {/* Staff bounce between the admin and the storefront constantly;
                before this the only way across was the address bar. */}
            <Button variant="ghost" size="sm" asChild>
              <Link href="/" target="_blank" rel="noreferrer">
                View shop
                <ExternalLink data-icon="inline-end" />
              </Link>
            </Button>

            {session?.user && (
              <>
                <Avatar size="sm">
                  {session.user.image && (
                    <AvatarImage src={session.user.image} alt="" aria-hidden />
                  )}
                  <AvatarFallback>
                    {session.user.name?.charAt(0)?.toUpperCase() ?? "A"}
                  </AvatarFallback>
                </Avatar>
                <span className="hidden text-sm text-muted-foreground sm:inline">
                  {session.user.name ?? session.user.email}
                </span>
                <form
                  action={async () => {
                    "use server"
                    await signOut({ redirectTo: "/" })
                  }}
                >
                  <Button type="submit" variant="ghost" size="sm">
                    Sign out
                  </Button>
                </form>
              </>
            )}
          </div>
        </header>

        <div className="flex-1 p-4 md:p-6">
          <div className="mx-auto w-full max-w-[1400px] space-y-6">
            {children}
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
