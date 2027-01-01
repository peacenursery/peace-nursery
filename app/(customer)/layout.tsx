import { Suspense } from "react";
import { SiteHeader } from "@/components/customer/site-header";
import { SiteFooter } from "@/components/customer/site-footer";
import { MobileNav } from "@/components/customer/mobile-nav";
import { GuestCartMerge } from "@/components/customer/guest-cart";
import { auth } from "@/lib/auth";
import { getCartItemCount } from "@/lib/actions/cart";
import {
  getNotifications,
  getUnreadNotificationCount,
} from "@/lib/actions/in-app-notifications";
import { ChatWidget } from "@/components/customer/chat-widget";
import { getUnreadSupportCount } from "@/lib/actions/support";
import { getCategories } from "@/lib/actions/categories";
import { SUPPORT_CHAT_ENABLED } from "@/lib/constants";
import { getHomeContent } from "@/lib/actions/home-content";
import { contactFrom } from "@/lib/contact-info";

export default async function CustomerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [
    session,
    cartCount,
    notifications,
    unreadCount,
    unreadSupport,
    categories,
    home,
  ] = await Promise.all([
    auth(),
    getCartItemCount(),
    getNotifications(),
    getUnreadNotificationCount(),
    SUPPORT_CHAT_ENABLED ? getUnreadSupportCount() : Promise.resolve(0),
    getCategories(),
    getHomeContent(),
  ]);

  // An empty category is a dead end in the nav, so it is not offered. The
  // count includes only direct assignments, which is what the shop's
  // `?category=` filter matches on.
  const navCategories = categories
    .filter((category) => category._count.products > 0)
    .map(({ id, name, slug }) => ({ id, name, slug }));

  return (
    <>
      <SiteHeader
        session={session}
        cartCount={cartCount}
        notifications={notifications}
        unreadCount={unreadCount}
        categories={navCategories}
        topLine={home.footer.topLine}
      />

      {/* `overflow-x: clip` (not `hidden`) keeps decorative cutouts that bleed
          past a section edge from adding a horizontal scrollbar, without
          trapping `position: sticky` the way `hidden` would. */}
      {/* At least a full screen tall, so the footer always starts below the
          fold and never rides up a short page (a profile, an empty cart). */}
      <main className="min-h-dvh flex-1 overflow-x-clip">{children}</main>

      <SiteFooter footer={home.footer} contact={contactFrom(home.contact)} />

      {/* The bottom nav is a 64px fixed overlay on phones. Without this spacer
          it sits on top of the last rows of the footer. A product page's
          pinned buy bar stacks on top of the nav, so its height is added
          here once (globals.css sets it) rather than as padding mid-page. */}
      <div
        aria-hidden
        className="h-[calc(var(--pn-mobile-nav-height)+var(--pn-buy-bar-height,0px))] shrink-0 bg-pn-forest-pine md:hidden"
      />

      <MobileNav cartCount={cartCount} />
      {session?.user && <GuestCartMerge />}

      {/* Signed-in only: a ticket needs an owner, and the actions reject
          anonymous callers anyway. Deferred past first launch — flip
          SUPPORT_CHAT_ENABLED when ready (docs/MARKETPLACE_PLAN.md, Phase 6). */}
      {/* Suspense: the widget reads `?chat=` (useSearchParams) to open itself
          from notification and order-page links. */}
      {SUPPORT_CHAT_ENABLED && (
        <Suspense fallback={null}>
          <ChatWidget signedIn={!!session?.user} unreadCount={unreadSupport} />
        </Suspense>
      )}
    </>
  );
}
