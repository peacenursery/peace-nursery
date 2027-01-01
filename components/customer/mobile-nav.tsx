"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Leaf, Search, ShoppingBag, User } from "lucide-react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { CartBadge } from "@/components/customer/cart-badge";
import { useCartCount } from "@/components/customer/guest-cart";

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

export function MobileNav({ cartCount: saved }: { cartCount: number }) {
  const cartCount = useCartCount(saved);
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
                  {href === "/cart" && <CartBadge count={cartCount} className="-top-1.5 -right-2" />}
                </span>
                {label}
                {href === "/cart" && cartCount > 0 && (
                  <span className="sr-only">
                    , {cartCount} {cartCount === 1 ? "item" : "items"}
                  </span>
                )}
                {/* The active marker is a shape, not just a colour. It slides to
                    the new tab rather than blinking between them. */}
                {active && (
                  <motion.span
                    layoutId="pn-mobile-nav-active"
                    aria-hidden
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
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
