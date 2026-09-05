import { SiteHeader } from "@/components/customer/site-header";
import { SiteFooter } from "@/components/customer/site-footer";
import { MobileNav } from "@/components/customer/mobile-nav";
import { auth } from "@/lib/auth";
import { getCartItemCount } from "@/lib/actions/cart";
import {
  getNotifications,
  getUnreadNotificationCount,
} from "@/lib/actions/in-app-notifications";
import { ChatWidget } from "@/components/customer/chat-widget";
import { getUnreadSupportCount } from "@/lib/actions/support";

export default async function CustomerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [session, cartCount, notifications, unreadCount, unreadSupport] =
    await Promise.all([
      auth(),
      getCartItemCount(),
      getNotifications(),
      getUnreadNotificationCount(),
      getUnreadSupportCount(),
    ]);

  return (
    <>
      <SiteHeader
        session={session}
        cartCount={cartCount}
        notifications={notifications}
        unreadCount={unreadCount}
      />

      <main className="flex-1">{children}</main>

      <SiteFooter />

      {/* The bottom nav is a 64px fixed overlay on phones. Without this spacer
          it sits on top of the last rows of the footer. */}
      <div
        aria-hidden
        className="h-(--pn-mobile-nav-height) shrink-0 bg-pn-forest-pine md:hidden"
      />

      <MobileNav cartCount={cartCount} />

      {/* Signed-in only: a ticket needs an owner, and the actions reject
          anonymous callers anyway. */}
      {session?.user && <ChatWidget unreadCount={unreadSupport} />}
    </>
  );
}
