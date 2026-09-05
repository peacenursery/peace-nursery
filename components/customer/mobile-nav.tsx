"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Leaf, Search, ShoppingBag, User } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * One-thumb bottom navigation (Guide §25/§26). Phone only — from md up the
 * header carries the same destinations.
 *
 * Five targets, each at least 44px, each labelled in text as well as by icon
 * so the active state is never carried by colour alone (Guide §27).
 */
const ITEMS = [
  { href: "/", label: "Home", icon: Home, exact: true },
  { href: "/shop", label: "Shop", icon: Leaf, exact: false },
  { href: "/search", label: "Search", icon: Search, exact: false },
  { href: "/cart", label: "Cart", icon: ShoppingBag, exact: false },
  { href: "/account", label: "Account", icon: User, exact: false },
] as const;

export function MobileNav({ cartCount }: { cartCount: number }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-pn-ivory pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="flex">
        {ITEMS.map(({ href, label, icon: Icon, exact }) => {
          const active = exact
            ? pathname === href
            : pathname === href || pathname.startsWith(`${href}/`);

          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-16 flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium transition-colors",
                  active ? "text-primary" : "text-muted-foreground"
                )}
              >
                <span className="relative">
                  <Icon
                    className="size-5"
                    strokeWidth={active ? 2.25 : 1.75}
                    aria-hidden
                  />
                  {href === "/cart" && cartCount > 0 && (
                    <span
                      aria-hidden
                      className="absolute -top-1.5 -right-2 flex size-4 items-center justify-center rounded-full bg-pn-marigold text-[10px] font-semibold text-pn-charcoal"
                    >
                      {cartCount > 9 ? "9+" : cartCount}
                    </span>
                  )}
                </span>
                {label}
                {href === "/cart" && cartCount > 0 && (
                  <span className="sr-only">
                    , {cartCount} {cartCount === 1 ? "item" : "items"}
                  </span>
                )}
                {/* The active marker is a shape, not just a colour. */}
                {active && (
                  <span
                    aria-hidden
                    className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-primary"
                  />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
