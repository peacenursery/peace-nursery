import Link from "next/link";
import { Search, ShoppingCart, LogIn } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import { DeliveryPromise } from "@/components/customer/delivery-promise";
import { auth } from "@/lib/auth";
import { getCartItemCount } from "@/lib/actions/cart";
import { APP_NAME } from "@/lib/constants";
import { NotificationBell } from "@/components/customer/notification-bell";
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
      <header className="sticky top-0 z-40 border-b bg-card">
        <div className="pn-container flex h-14 items-center gap-4">
          <Logo />

          <nav className="hidden items-center gap-1 md:flex">
            <Button variant="ghost" size="sm" asChild>
              <Link href="/shop">Shop</Link>
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/shop?commerceMode=QUICK">Quick</Link>
            </Button>
          </nav>

          <DeliveryPromise />

          <form action="/shop" method="GET" className="ml-auto hidden max-w-xs flex-1 md:block">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                name="search"
                placeholder="Search plants…"
                className="pl-8"
              />
            </div>
          </form>

          <div className="ml-auto flex items-center gap-2 md:ml-0">
            {session?.user && (
              <NotificationBell
                notifications={notifications}
                unreadCount={unreadCount}
              />
            )}

            <Button variant="ghost" size="icon" asChild>
              <Link href="/cart" className="relative">
                <ShoppingCart />
                {cartCount > 0 && (
                  <Badge className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center p-0 text-[10px]">
                    {cartCount}
                  </Badge>
                )}
              </Link>
            </Button>

            {session?.user ? (
              <Link href="/account">
                <Avatar size="sm">
                  {session.user.image && (
                    <AvatarImage src={session.user.image} alt={session.user.name ?? ""} />
                  )}
                  <AvatarFallback>
                    {session.user.name?.charAt(0)?.toUpperCase() ?? "U"}
                  </AvatarFallback>
                </Avatar>
              </Link>
            ) : (
              <Button variant="ghost" size="icon-sm" asChild>
                <Link href="/auth/login">
                  <LogIn />
                </Link>
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      {/* Signed-in only: a ticket needs an owner, and the actions reject
          anonymous callers anyway. */}
      {session?.user && <ChatWidget unreadCount={unreadSupport} />}

      <footer className="border-t bg-card">
        <div className="pn-container py-8">
          <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:justify-between sm:text-left">
            <div>
              <p className="font-display text-lg font-semibold">{APP_NAME}</p>
              <p className="text-sm text-muted-foreground">
                Plants, pots and little things that make home feel more like yours.
              </p>
            </div>
            <nav className="flex gap-4 text-sm text-muted-foreground">
              <Link href="/shop" className="hover:text-foreground">
                Shop
              </Link>
              <Link href="/account" className="hover:text-foreground">
                Account
              </Link>
              <Link href="/account/orders" className="hover:text-foreground">
                Orders
              </Link>
            </nav>
          </div>
          <Separator className="my-4" />
          <p className="text-center text-xs text-muted-foreground">
            &copy; {new Date().getFullYear()} {APP_NAME}. All rights reserved.
          </p>
        </div>
      </footer>
    </>
  );
}
