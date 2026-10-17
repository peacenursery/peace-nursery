import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { OutletSidebar } from "@/components/outlet/outlet-sidebar";
import { StatusPill } from "@/components/admin/status-pill";
import { requireOutletPage } from "@/lib/outlet-guard";
import { signOut } from "@/lib/auth";

/**
 * The outlet panel shell: the same quiet staff-tool frame as the admin
 * (Guide §25), on a phone-first page. Membership is checked here for every
 * page under /outlet/[slug]; each action checks its own permission again.
 */
export default async function OutletLayout(props: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await props.params;
  const access = await requireOutletPage(slug);

  return (
    <SidebarProvider className="pn-admin">
      <OutletSidebar
        slug={access.outlet.slug}
        name={access.outlet.name}
        permissions={[...access.permissions]}
      />
      <SidebarInset className="bg-pn-cream">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-pn-cream/95 px-4 backdrop-blur-sm">
          <SidebarTrigger />
          <Separator orientation="vertical" className="h-6" />
          <p className="truncate text-sm font-semibold">{access.outlet.name}</p>
          {access.outlet.status !== "ACTIVE" && <StatusPill status={access.outlet.status} />}
          <div className="ml-auto flex items-center gap-2">
            <Button variant="ghost" size="sm" asChild>
              <Link href={`/store/${access.outlet.slug}`} target="_blank" rel="noreferrer">
                Store page
                <ExternalLink data-icon="inline-end" />
              </Link>
            </Button>
            <form
              action={async () => {
                "use server";
                await signOut({ redirectTo: "/" });
              }}
            >
              <Button type="submit" variant="ghost" size="sm">
                Sign out
              </Button>
            </form>
          </div>
        </header>
        <div className="flex-1 p-4 md:p-6">
          <div className="mx-auto w-full max-w-[1200px] space-y-6">{props.children}</div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
