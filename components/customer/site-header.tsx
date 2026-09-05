import Link from "next/link";
import { LogIn, ShoppingBag } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { DeliveryPromise } from "@/components/customer/delivery-promise";
import { NotificationBell } from "@/components/customer/notification-bell";
import { SearchCommand } from "@/components/customer/search-command";
import type { Session } from "next-auth";

type Notifications = React.ComponentProps<typeof NotificationBell>;

/**
 * Two bands, in the order the audience needs them.
 *
 * The Forest Pine strip on top carries the delivery promise, which is the most
 * differentiating thing this shop has and the first thing a returning visitor
 * should see (redesign brief §7.1). It also does the colour-budget work: a
 * deep band on every page is what moves the site off "wall of white" without
 * painting the interface green (Guide §6).
 *
 * The main bar sits on Cream — the brand canvas — not on a card surface.
 */
export function SiteHeader({
  session,
  cartCount,
  notifications,
  unreadCount,
}: {
  session: Session | null;
  cartCount: number;
  notifications: Notifications["notifications"];
  unreadCount: number;
}) {
  return (
    <header className="sticky top-0 z-40">
      <div className="pn-band-pine">
        <div className="pn-container flex min-h-9 items-center justify-between gap-4 py-0.5">
          <DeliveryPromise />
          <p className="hidden shrink-0 text-xs text-muted-foreground md:block">
            Grown in Hazaribagh
          </p>
        </div>
      </div>

      <div className="border-b border-border/70 bg-pn-cream/95 backdrop-blur-sm">
        <div className="pn-container flex h-16 items-center gap-3 md:gap-6">
          <Logo priority />

          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            <HeaderLink href="/shop">Shop</HeaderLink>
            <HeaderLink href="/shop?commerceMode=QUICK">Quick</HeaderLink>
          </nav>

          <div className="ml-auto hidden w-full max-w-sm md:block">
            <SearchCommand />
          </div>

          <div className="ml-auto flex items-center gap-1 md:ml-0">
            {session?.user && (
              <NotificationBell
                notifications={notifications}
                unreadCount={unreadCount}
              />
            )}

            <Button variant="ghost" size="icon-lg" asChild>
              <Link href="/cart" className="relative" aria-label={cartLabel(cartCount)}>
                <ShoppingBag />
                {cartCount > 0 && (
                  // Marigold on Charcoal — the accent's one job in the shell.
                  <span
                    aria-hidden
                    className="absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-pn-marigold text-[10px] font-semibold text-pn-charcoal"
                  >
                    {cartCount > 9 ? "9+" : cartCount}
                  </span>
                )}
              </Link>
            </Button>

            {session?.user ? (
              <Link
                href="/account"
                aria-label="Your account"
                className="hidden size-11 items-center justify-center rounded-md md:flex"
              >
                <Avatar size="sm">
                  {session.user.image && (
                    <AvatarImage
                      src={session.user.image}
                      alt=""
                      aria-hidden
                    />
                  )}
                  <AvatarFallback>
                    {session.user.name?.charAt(0)?.toUpperCase() ?? "U"}
                  </AvatarFallback>
                </Avatar>
              </Link>
            ) : (
              <Button
                variant="ghost"
                size="icon-lg"
                className="hidden md:inline-flex"
                asChild
              >
                <Link href="/auth/login" aria-label="Sign in">
                  <LogIn />
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

function cartLabel(count: number) {
  if (count === 0) return "Cart, empty";
  return `Cart, ${count} ${count === 1 ? "item" : "items"}`;
}

function HeaderLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="flex h-11 items-center rounded-md px-3 text-sm font-medium transition-colors hover:bg-pn-sage-100"
    >
      {children}
    </Link>
  );
}
