"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart, Leaf, Package, RotateCcw, Sparkles, User } from "lucide-react";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/account", label: "Overview", icon: User, exact: true },
  { href: "/account/orders", label: "Orders", icon: Package, exact: false },
  { href: "/account/returns", label: "Returns", icon: RotateCcw, exact: false },
  { href: "/account/wishlist", label: "Wishlist", icon: Heart, exact: false },
  { href: "/account/plants", label: "My plants", icon: Leaf, exact: false },
  { href: "/account/points", label: "Peace Points", icon: Sparkles, exact: false },
] as const;

export function AccountNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Account" className="-mx-1 overflow-x-auto pb-1">
      <ul className="flex min-w-max gap-1">
        {LINKS.map(({ href, label, icon: Icon, exact }) => {
          const active = exact
            ? pathname === href
            : pathname === href || pathname.startsWith(`${href}/`);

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
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
