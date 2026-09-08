import Link from "next/link";
import { Heart, LogIn, ShoppingBag } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { DeliveryPromise } from "@/components/customer/delivery-promise";
import { NotificationBell } from "@/components/customer/notification-bell";
import { SearchCommand } from "@/components/customer/search-command";
import { PromoMarquee } from "@/components/customer/promo-marquee";
import type { Session } from "next-auth";

type Notifications = React.ComponentProps<typeof NotificationBell>;

/**
 * The nav's fixed half. The other half is the real category list, passed in
 * from the layout rather than hard-coded: a slug typed here would 404 the
 * day someone renames a category in the admin, and an empty grid behind a
 * nav item is worse than no nav item.
 */
const STATIC_NAV = [
  { href: "/services/diagnosis", label: "Dr. Green" },
  { href: "/plant-match", label: "Plant match" },
  { href: "/our-story", label: "Our story" },
] as const;

/**
 * Three bands, in the order the audience needs them.
 *
 * The marquee on top is admin-written offers and renders nothing when there
 * are none. Below it the Forest Pine strip carries the delivery promise,
 * which is the most differentiating thing this shop has and the first thing a
 * returning visitor should see (redesign brief §7.1) — it also does the
 * colour-budget work that moves the site off "wall of white" without painting
 * the interface green (Guide §6).
 *
 * The main bar sits on Cream — the brand canvas — not on a card surface, and
 * gives search the middle of the row rather than a corner: it is how most
 * people navigate a shop, and it was previously a narrow box pushed right.
 */
export function SiteHeader({
  session,
  cartCount,
  notifications,
  unreadCount,
  categories,
}: {
  session: Session | null;
  cartCount: number;
  notifications: Notifications["notifications"];
  unreadCount: number;
  /** Top-level, active categories that actually hold products. */
  categories: { id: string; name: string; slug: string }[];
}) {
  return (
    <header className="sticky top-0 z-40">
      <PromoMarquee />

      <div className="pn-band-pine">
        <div className="pn-container-header flex min-h-9 items-center justify-between gap-4 py-0.5">
          <DeliveryPromise />
          <p className="hidden shrink-0 text-xs text-muted-foreground md:block">
            Grown in Hazaribagh
          </p>
        </div>
      </div>

      <div className="border-b border-border/70 bg-pn-cream/95 backdrop-blur-sm">
        <div className="pn-container-header flex h-14 items-center gap-3 md:gap-6">
          <Logo priority />

          <div className="mx-auto hidden w-full max-w-xl md:block">
            <SearchCommand />
          </div>

          <div className="ml-auto flex items-center gap-1 md:ml-0">
            {session?.user && (
              <NotificationBell
                notifications={notifications}
                unreadCount={unreadCount}
              />
            )}

            {/* Saved items had no route into them from anywhere in the shell
                — only from inside the account section, which is where nobody
                looks for them. */}
            {session?.user && (
              <Button variant="ghost" size="icon-lg" asChild>
                <Link href="/account/wishlist" aria-label="Saved for later">
                  <Heart />
                </Link>
              </Button>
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
                className="hidden size-11 items-center justify-center rounded-lg md:flex"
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

        {/* The category row is desktop-only: on a phone the same destinations
            are in MobileNav and the drawer, and a second scrolling strip of
            links here would push the product grid below the fold. */}
        <nav
          aria-label="Categories"
          className="pn-container-header hidden h-9 items-center justify-center gap-1 pb-1 md:flex"
        >
          <HeaderLink href="/shop">Shop all</HeaderLink>
          {categories.map((category) => (
            <HeaderLink
              key={category.id}
              href={`/shop?category=${category.slug}`}
            >
              {category.name}
            </HeaderLink>
          ))}
          {STATIC_NAV.map((item) => (
            <HeaderLink key={item.href} href={item.href}>
              {item.label}
            </HeaderLink>
          ))}
        </nav>
      </div>
    </header>
  );
}

function cartLabel(count: number) {
  if (count === 0) return "Cart, empty";
  return `Cart, ${count} ${count === 1 ? "item" : "items"}`;
}

/**
 * A category link.
 *
 * The hover used to be a sage fill, which on a Cream bar reads as a disabled
 * button rather than a hover — the two grounds are four points apart. It is a
 * marigold underline now: the accent appears only on intent, which is the one
 * way a 1.78:1 colour can be used at this size without carrying meaning.
 */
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
      className="group flex h-9 items-center px-3 text-sm font-medium"
    >
      <span className="pn-underline-accent pb-1">{children}</span>
    </Link>
  );
}
