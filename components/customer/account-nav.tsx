"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import {
  Bell,
  Heart,
  Leaf,
  MapPin,
  Package,
  RotateCcw,
  Sparkles,
  User,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { PANEL_ICONS } from "@/components/shared/panel-switcher";
import type { Panel } from "@/lib/panels";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/account/plants", label: "Plant collection", icon: Leaf, exact: false },
  { href: "/account", label: "Profile", icon: User, exact: true },
  { href: "/account/orders", label: "My orders", icon: Package, exact: false },
  { href: "/account/returns", label: "Returns", icon: RotateCcw, exact: false },
  { href: "/account/wishlist", label: "Wishlist", icon: Heart, exact: false },
  { href: "/account/points", label: "Peace Points", icon: Sparkles, exact: false },
  { href: "/account/addresses", label: "Addresses", icon: MapPin, exact: false },
  {
    href: "/account/notifications",
    label: "Notifications",
    icon: Bell,
    exact: false,
  },
] as const;

/**
 * The account sidebar.
 *
 * A rail on desktop and a scrolling row of chips on phones — seven vertical
 * rows above the content would push every account page's first line off the
 * screen. The two share one link list so they cannot drift apart.
 *
 * The badge counts plants that actually want water today. It is a real number
 * or it is absent; there is no decorative dot.
 */
export function AccountNav({
  user,
  plantsDue,
  work,
}: {
  user: { name: string | null; email: string | null; image: string | null };
  plantsDue: number;
  /** Admin, shops and delivery, for someone who works here too. */
  work: Panel[];
}) {
  const pathname = usePathname();
  const chipsRef = useRef<HTMLElement>(null);

  // The chip row is wider than a phone, so the current page's chip can sit
  // off-screen to the right. Centre it in the row (not the page) on arrival.
  useEffect(() => {
    const row = chipsRef.current;
    const active = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && active) {
      const r = row.getBoundingClientRect();
      const a = active.getBoundingClientRect();
      row.scrollLeft += a.left - r.left - (r.width - a.width) / 2;
    }
  }, [pathname]);

  const isActive = (href: string, exact: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  const badgeFor = (href: string) =>
    href === "/account/plants" && plantsDue > 0 ? plantsDue : null;

  return (
    <>
      {/* Desktop rail */}
      <nav
        aria-label="Account"
        className="hidden md:sticky md:top-24 md:block md:self-start"
      >
        <div className="pn-card p-4">
          <div className="flex items-center gap-3 px-1 pb-4">
            <Avatar size="sm">
              {user.image && <AvatarImage src={user.image} alt="" aria-hidden />}
              <AvatarFallback>
                {user.name?.charAt(0)?.toUpperCase() ?? "U"}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {user.name ?? "Your account"}
              </p>
              {/* Their email, not an invented title — it is the one thing
                  that confirms which account they are looking at. */}
              <p className="truncate text-xs text-muted-foreground">
                {user.email ?? "Signed in"}
              </p>
            </div>
          </div>

          <ul className="space-y-0.5 border-t border-border pt-3">
            {LINKS.map(({ href, label, icon: Icon, exact }) => {
              const active = isActive(href, exact);
              const badge = badgeFor(href);

              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm transition-[color,background-color,transform] duration-200",
                      active
                        ? "bg-pn-green-50 font-medium text-primary"
                        : "text-pn-neutral-700  hover:bg-pn-sage-100"
                    )}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden />
                    <span className="flex-1 truncate">{label}</span>
                    {badge !== null && (
                      <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-pn-marigold px-1.5 text-[0.6875rem] font-semibold text-pn-charcoal">
                        {badge}
                        <span className="sr-only"> plants need water</span>
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
          {work.length > 0 && (
            <div className="mt-3 border-t border-border pt-3">
              <p className="px-3 pb-1 text-xs font-medium text-muted-foreground">Your work</p>
              <ul className="space-y-0.5">
                {work.map((p) => {
                  const Icon = PANEL_ICONS[p.kind];
                  return (
                    <li key={p.href}>
                      <Link href={p.href} className="flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm text-pn-neutral-700 hover:bg-pn-sage-100">
                        <Icon className="size-4 shrink-0" aria-hidden />
                        <span className="truncate">{p.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </nav>

      {/* Phone chips. The row bleeds to the screen edges and fades out on
          the right, so a cut-off chip reads as "scroll for more" rather than
          as a layout bug; the end padding lets the last chip clear the fade. */}
      <nav
        ref={chipsRef}
        aria-label="Account"
        className="-mx-4 overflow-x-auto pb-1 [scrollbar-width:none] [mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)] md:hidden"
      >
        <ul className="flex w-max gap-2 pr-10 pl-4">
          {work.map((p) => {
            const Icon = PANEL_ICONS[p.kind];
            return (
              <li key={p.href}>
                <Link href={p.href} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-pn-green-700 px-4 text-sm font-medium text-pn-neutral-0">
                  <Icon className="size-4" aria-hidden />
                  {p.label}
                </Link>
              </li>
            );
          })}
          {LINKS.map(({ href, label, icon: Icon, exact }) => {
            const active = isActive(href, exact);
            const badge = badgeFor(href);

            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm transition-colors",
                    active
                      ? "border-primary bg-pn-green-50 font-medium text-primary"
                      : "border-border bg-pn-ivory hover:border-pn-sage-400"
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                  {label}
                  {badge !== null && (
                    <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-pn-marigold px-1.5 text-[0.6875rem] font-semibold text-pn-charcoal">
                      {badge}
                      <span className="sr-only"> plants need water</span>
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
