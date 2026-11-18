import Link from "next/link";
import { ExternalLink, LogOut } from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth";

/**
 * The top bar of every staff tool — admin, outlet and rider. One height,
 * one order: menu, where you are, a way out to the public site, sign out.
 * `sidebar` is false for the rider, who has one screen and no menu.
 */
export function WorkHeader({
  title,
  badge,
  external,
  sidebar = true,
  children,
}: {
  title: string;
  badge?: React.ReactNode;
  external?: { href: string; label: string };
  sidebar?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-pn-cream/95 px-4 backdrop-blur-sm">
      {sidebar && (
        <>
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="my-auto h-6" />
        </>
      )}
      <p className="min-w-0 truncate text-sm font-semibold">{title}</p>
      {badge}
      <div className="ml-auto flex shrink-0 items-center gap-1">
        {children}
        {external && (
          <Button variant="ghost" size="sm" asChild>
            <Link href={external.href} target="_blank" rel="noreferrer" aria-label={external.label}>
              <span className="hidden sm:inline">{external.label}</span>
              <ExternalLink data-icon="inline-end" aria-hidden />
            </Link>
          </Button>
        )}
        <form
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/" });
          }}
        >
          <Button type="submit" variant="ghost" size="sm" aria-label="Sign out">
            <LogOut className="sm:hidden" aria-hidden />
            <span className="hidden sm:inline">Sign out</span>
          </Button>
        </form>
      </div>
    </header>
  );
}
