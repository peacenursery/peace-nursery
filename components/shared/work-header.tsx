import Link from "next/link";
import { ExternalLink, LogOut } from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { auth, signOut } from "@/lib/auth";
import { panelsFor } from "@/lib/panels";
import { cn } from "@/lib/utils";
import { PanelSwitcher } from "@/components/shared/panel-switcher";
import { WorkNotifications } from "@/components/shared/work-notifications";
import { CommandPalette, type PaletteLink } from "@/components/shared/command-palette";

/**
 * The inset ivory sheet the admin and outlet pages sit on (with the sidebar
 * `variant="inset"`): margin, radius and a soft charcoal-tinted lift.
 */
export const WORK_SHEET =
  "pn-work-sheet min-w-0 md:peer-data-[variant=inset]:m-3 md:peer-data-[variant=inset]:ml-0 md:peer-data-[variant=inset]:peer-data-[state=collapsed]:ml-3 md:peer-data-[variant=inset]:rounded-[1.25rem] md:peer-data-[variant=inset]:shadow-pn-sm md:peer-data-[variant=inset]:ring-1 md:peer-data-[variant=inset]:ring-pn-charcoal/7";

/**
 * The top bar of every staff tool — admin, outlet and rider. One height,
 * one order: menu, where you are, a way out to the public site, who is
 * signed in (and their other panels), sign out. `sidebar` is false for the rider, who has one screen
 * and no menu.
 */
export async function WorkHeader({
  title,
  badge,
  external,
  sidebar = true,
  user,
  palette,
  children,
}: {
  title: string;
  badge?: React.ReactNode;
  external?: { href: string; label: string };
  sidebar?: boolean;
  user?: { name?: string | null; email?: string | null; image?: string | null; role?: string } | null;
  /** Ctrl/⌘+K search: the portal's pages, and the outlet slug to scope records to one shop. */
  palette?: { pages: PaletteLink[]; outlet?: string };
  children?: React.ReactNode;
}) {
  const session = user ? await auth() : null;
  const panels = session ? await panelsFor(session.user.id) : [];
  return (
    <header
      className={cn(
        "sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-pn-neutral-200 bg-pn-ivory/90 px-4 backdrop-blur-md md:px-6",
        sidebar && "md:rounded-t-[1.25rem]"
      )}
    >
      {sidebar && (
        <SidebarTrigger className="-ml-1.5 size-9 rounded-xl text-pn-neutral-700 hover:bg-pn-sage-100" />
      )}
      <p className="min-w-0 truncate text-base font-semibold tracking-tight">{title}</p>
      {badge}
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        {palette && <CommandPalette pages={palette.pages} outlet={palette.outlet} />}
        {children}
        {external && (
          <Button variant="outline" size="sm" className="h-9 rounded-xl border-pn-neutral-300 bg-pn-ivory" asChild>
            <Link href={external.href} target="_blank" rel="noreferrer" aria-label={`${external.label} (opens in a new tab)`}>
              <span className="hidden sm:inline">{external.label}</span>
              <ExternalLink data-icon="inline-end" aria-hidden />
            </Link>
          </Button>
        )}
        {user && <WorkNotifications />}
        {user && (
          <PanelSwitcher panels={panels}>
            <Avatar className="size-9 ring-2 ring-pn-sage-200">
              {user.image && <AvatarImage src={user.image} alt="" aria-hidden />}
              <AvatarFallback className="bg-pn-green-100 text-sm font-semibold text-pn-green-700">
                {(user.name ?? user.email ?? "?").charAt(0).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <span className="hidden min-w-0 flex-col text-left leading-tight lg:flex">
              <span className="max-w-40 truncate text-sm font-semibold">{user.name ?? user.email}</span>
              {user.role && <span className="text-xs text-pn-neutral-650">{user.role}</span>}
            </span>
          </PanelSwitcher>
        )}
        <form
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/" });
          }}
        >
          <Button
            type="submit"
            variant="ghost"
            size="icon"
            className="size-9 rounded-xl text-pn-neutral-700 hover:bg-pn-sage-100"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut aria-hidden />
          </Button>
        </form>
      </div>
    </header>
  );
}
