"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Banknote, House, ListChecks, Map as MapIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/rider", label: "Today", icon: House, exact: true },
  { href: "/rider/deliveries", label: "Deliveries", icon: ListChecks },
  { href: "/rider/map", label: "Map", icon: MapIcon },
  { href: "/rider/cash", label: "Cash", icon: Banknote },
] as const;

/**
 * The delivery app's four places. On a phone, a thumb-height tab bar pinned
 * to the bottom (like any delivery app); from md up, tabs under the header.
 * `active` counts open drops so the Deliveries tab says when work is waiting.
 */
export function RiderNav({ active }: { active: number }) {
  const pathname = usePathname();
  const current = (t: (typeof TABS)[number]) =>
    "exact" in t ? pathname === t.href : pathname === t.href || pathname.startsWith(`${t.href}/`);

  return (
    <>
      <nav aria-label="Delivery app" className="sticky top-16 z-10 hidden border-b border-pn-neutral-200 bg-pn-cream/95 backdrop-blur md:block">
        <ul className="mx-auto flex max-w-6xl gap-1 px-6">
          {TABS.map((t) => (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={current(t) ? "page" : undefined}
                className={cn(
                  "relative inline-flex h-12 items-center gap-2 px-3 text-sm font-medium transition-colors",
                  current(t) ? "text-pn-green-700" : "text-pn-neutral-650 hover:text-foreground"
                )}
              >
                <t.icon className="size-4" aria-hidden />
                {t.label}
                {t.href === "/rider/deliveries" && active > 0 && (
                  <span className="rounded-full bg-pn-green-700 px-1.5 text-xs font-semibold text-pn-neutral-0 tabular-nums">{active}</span>
                )}
                {current(t) && <span aria-hidden className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-pn-green-700" />}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <nav
        aria-label="Delivery app"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-pn-neutral-200 bg-pn-ivory pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <ul className="flex">
          {TABS.map((t) => (
            <li key={t.href} className="flex-1">
              <Link
                href={t.href}
                aria-current={current(t) ? "page" : undefined}
                className={cn(
                  "relative flex h-16 flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium",
                  current(t) ? "text-pn-green-700" : "text-pn-neutral-650"
                )}
              >
                <span className="relative">
                  <t.icon className="size-5" strokeWidth={current(t) ? 2.25 : 1.75} aria-hidden />
                  {t.href === "/rider/deliveries" && active > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 grid min-w-4 place-items-center rounded-full bg-pn-green-700 px-1 text-[0.625rem] leading-4 font-semibold text-pn-neutral-0 tabular-nums">
                      {active}
                    </span>
                  )}
                </span>
                {t.label}
                {current(t) && <span aria-hidden className="absolute inset-x-6 top-0 h-0.5 rounded-full bg-pn-green-700" />}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
