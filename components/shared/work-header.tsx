import Image from "next/image";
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

type WorkUser = { name?: string | null; email?: string | null; image?: string | null; role?: string };

/**
 * Who is signed in, their other panels, and sign out. It sits at the foot of
 * the green menu (`dark`), or in the top bar of a panel without a menu.
 */
export async function WorkAccount({ user, dark = false }: { user: WorkUser; dark?: boolean }) {
  const session = await auth();
  const panels = session ? await panelsFor(session.user.id) : [];
  return (
    <div className={cn("flex items-center", dark && "rounded-2xl bg-pn-green-800 p-1")}>
      <PanelSwitcher panels={panels} dark={dark}>
        <Avatar className="size-9">
          {user.image && <AvatarImage src={user.image} alt="" aria-hidden />}
          <AvatarFallback className={cn("text-sm font-bold", dark ? "bg-pn-gold-100 text-pn-charcoal" : "bg-pn-green-100 text-pn-green-700")}>
            {(user.name ?? user.email ?? "?").charAt(0).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <span className={cn("min-w-0 flex-1 flex-col text-left leading-tight", dark ? "flex" : "hidden lg:flex")}>
          <span className="max-w-40 truncate text-sm font-semibold">{user.name ?? user.email}</span>
          {user.role && <span className={cn("truncate text-xs", dark ? "text-pn-green-200" : "text-pn-neutral-650")}>{user.role}</span>}
        </span>
      </PanelSwitcher>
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
          className={cn("size-10 rounded-xl", dark ? "text-pn-green-100 hover:bg-pn-green-700 hover:text-pn-neutral-0" : "text-pn-neutral-700 hover:bg-pn-sage-100")}
          aria-label="Sign out"
          title="Sign out"
        >
          <LogOut aria-hidden />
        </Button>
      </form>
    </div>
  );
}

/**
 * The top bar of every staff tool. With the menu (admin, shop) it holds the
 * search and, on phones, where you are; the account lives in the menu.
 * `sidebar` is false for the rider, who has no menu, so the account is here.
 */
export function WorkHeader({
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
  user?: WorkUser | null;
  /** Ctrl/⌘+K search: the portal's pages, and the outlet slug to scope records to one shop. */
  palette?: { pages: PaletteLink[]; outlet?: string };
  children?: React.ReactNode;
}) {
  return (
    <header className="print:hidden sticky top-0 z-20 flex h-16 items-center gap-2 bg-pn-cream/95 px-4 backdrop-blur-md md:h-[4.5rem] md:gap-3 md:px-8">
      {sidebar && <SidebarTrigger className={cn("-ml-2 size-10 rounded-xl text-pn-neutral-700 hover:bg-pn-sage-100", palette?.outlet && "max-md:hidden")} />}
      {!sidebar && <Image src="/assets/logo.png" alt="Peace Nursery" width={2400} height={1266} sizes="90px" priority className="h-10 w-auto" />}
      <p className={cn("min-w-0 truncate text-base font-bold tracking-tight", sidebar && "md:hidden")}>{title}</p>
      <div className="contents max-md:[&>*]:order-last">{palette && <CommandPalette pages={palette.pages} outlet={palette.outlet} />}</div>
      <div className="ml-auto flex shrink-0 items-center gap-1.5 md:gap-2.5">
        {children}
        {badge}
        {external && (
          <Button variant="outline" size="sm" className="hidden h-11 rounded-xl border-pn-neutral-300 bg-pn-ivory px-3.5 text-sm md:inline-flex" asChild>
            <Link href={external.href} target="_blank" rel="noreferrer" aria-label={`${external.label} (opens in a new tab)`}>
              {external.label}
              <ExternalLink data-icon="inline-end" aria-hidden />
            </Link>
          </Button>
        )}
        {user && <WorkNotifications />}
        {user && !sidebar && <WorkAccount user={user} />}
      </div>
    </header>
  );
}
