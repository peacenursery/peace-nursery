export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Bell, ChevronRight, Heart, MapPin, MessageCircle, Package, RotateCcw, Sparkles, User, type LucideIcon } from "lucide-react";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getMyPointsSummary } from "@/lib/actions/loyalty";
import { getMyPlants } from "@/lib/actions/plants";
import { panelsFor } from "@/lib/panels";
import { POINT_VALUE_PAISE, SOLD_ONLINE, SUPPORT_CHAT_ENABLED } from "@/lib/constants";
import { needsCode, orderHeadline, orderSteps } from "@/lib/order-glance";
import { daysUntil } from "@/lib/datetime";
import { CodeDigits, OrderSteps } from "@/components/customer/order-glance";
import { SignOutButton } from "@/components/customer/sign-out-button";
import { WaterButton } from "@/components/customer/water-button";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";
import { PANEL_ICONS } from "@/components/shared/panel-switcher";
import { Button } from "@/components/ui/button";

export const metadata = { title: "My Account" };

const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : more}`;

/** What's happening now (an order on its way, plants to water), then a way to everything else. */
export default async function AccountPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/auth/login");
  const userId = session.user.id;
  const moving = { userId, status: { in: ["CONFIRMED", "PROCESSING", "PACKED", "OUT_FOR_DELIVERY"] } };

  const [order, movingCount, orders, saved, openReturns, address, points, plants, panels] = await Promise.all([
    prisma.order.findFirst({
      where: moving,
      orderBy: { createdAt: "desc" },
      select: {
        id: true, orderNumber: true, status: true, createdAt: true, deliveredAt: true, deliveryOtp: true,
        items: { where: { cancelledAt: null }, select: { id: true, quantity: true, variant: { select: { product: { select: { media: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } } } } } } } },
        deliveries: { select: { mode: true, status: true, etaDaysMin: true, etaDaysMax: true, otp: true } },
      },
    }),
    prisma.order.count({ where: moving }),
    prisma.order.count({ where: { userId } }),
    prisma.wishlistItem.count({ where: { userId, product: SOLD_ONLINE } }),
    prisma.returnRequest.count({ where: { order: { userId }, status: "PENDING" } }),
    prisma.address.findFirst({ where: { userId }, orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }], select: { label: true, addressLine1: true } }),
    getMyPointsSummary(),
    getMyPlants(),
    panelsFor(userId),
  ]);

  const now = new Date();
  const due = plants.filter((p) => !p.isArchived && p.nextWaterAt && daysUntil(p.nextWaterAt, now) <= 0);
  const steps = order && orderSteps(order);
  const coded = order?.deliveries.find(needsCode);
  const code = coded && (order!.deliveryOtp ?? coded.otp);
  const photos = order?.items.flatMap((i) => i.variant.product.media.map((m) => m.url)).slice(0, 3) ?? [];
  const work = panels.filter((p) => p.kind !== "shop");
  const balance = points?.balance ?? 0;

  const tiles: { href: string; icon: LucideIcon; label: string; note: string }[] = [
    { href: "/account/orders", icon: Package, label: "Orders", note: orders ? `${orders.toLocaleString("en-IN")} so far` : "None yet" },
    { href: "/account/wishlist", icon: Heart, label: "Saved", note: saved ? many(saved, "thing") : "Nothing yet" },
    { href: "/account/points", icon: Sparkles, label: "Peace Points", note: balance ? `${balance.toLocaleString("en-IN")}, worth ₹${((balance * POINT_VALUE_PAISE) / 100).toLocaleString("en-IN")}` : "None yet" },
    { href: "/account/returns", icon: RotateCcw, label: "Returns", note: openReturns ? many(openReturns, "open", "open") : "Nothing open" },
  ];
  const rows: { href: string; icon: LucideIcon; label: string; note?: string }[] = [
    ...work.map((p) => ({ href: p.href, icon: PANEL_ICONS[p.kind], label: p.label, note: "Your work" })),
    { href: "/account/details", icon: User, label: "My details" },
    { href: "/account/addresses", icon: MapPin, label: "Addresses", note: address ? [address.label, address.addressLine1].filter(Boolean).join(", ") : "None saved" },
    { href: "/account/notifications", icon: Bell, label: "Notifications" },
    ...(SUPPORT_CHAT_ENABLED ? [{ href: "/account?chat=list", icon: MessageCircle, label: "Help and chat" }] : []),
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4 pb-2">
        <h1 className="min-w-0 break-words">{session.user.name ? `Hi ${session.user.name.split(" ")[0]}` : "Hi"}</h1>
        <SignOutButton className="hidden md:block" />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {order ? (
          <section aria-label="Your order" className="space-y-4 rounded-panel bg-pn-forest-pine p-5 text-pn-neutral-0">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="pn-editorial text-2xl leading-tight text-pn-neutral-0">{orderHeadline(order, now)}</h2>
                <p className="mt-1 text-sm break-words text-pn-green-200">
                  {order.orderNumber} · {many(order.items.reduce((n, i) => n + i.quantity, 0), "item")}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                {photos.map((url, i) => (
                  <Image key={i} src={url} alt="" width={44} height={44} className="size-11 rounded-xl object-cover" />
                ))}
              </div>
            </div>
            {steps && <OrderSteps {...steps} dark />}
            {code && (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/10 p-3.5">
                <p>
                  <span className="block font-bold">{coded.mode === "PICKUP" ? "Your pickup code" : "Your delivery code"}</span>
                  <span className="block text-[0.8125rem] text-pn-green-100">{coded.mode === "PICKUP" ? "Show it at the counter" : "Tell it at the door"}</span>
                </p>
                <CodeDigits code={code} />
              </div>
            )}
            <Button size="lg" className="h-12 w-full bg-pn-marigold font-bold text-pn-charcoal hover:bg-pn-gold-300" asChild>
              <Link href={`/account/orders/${order.id}`}>
                {coded?.mode === "PICKUP" ? "See this order" : "Track this order"}
                <ArrowRight data-icon="inline-end" />
              </Link>
            </Button>
            {movingCount > 1 && (
              <Link href="/account/orders" className="-my-2 flex min-h-11 items-center justify-center text-sm font-medium text-pn-neutral-0 underline-offset-4 hover:underline">
                {many(movingCount - 1, "more order")} on the way
              </Link>
            )}
          </section>
        ) : (
          <section className="pn-card p-5">
            <h2 className="text-lg font-semibold">Nothing on its way</h2>
            <p className="mt-1 text-sm text-muted-foreground">When you order, its delivery date and code show here.</p>
            <Button size="lg" className="mt-4" asChild>
              <Link href="/shop">
                Browse the shop
                <ArrowRight data-icon="inline-end" />
              </Link>
            </Button>
          </section>
        )}

        <section className="pn-card p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">
              {due.length > 0
                ? `${many(due.length, "plant")} ${due.length === 1 ? "needs" : "need"} water`
                : plants.some((p) => !p.isArchived)
                  ? "Your plants are watered"
                  : "No plants added yet"}
            </h2>
            <Link href="/account/plants" className="flex min-h-11 shrink-0 items-center text-sm font-bold text-primary underline-offset-4 hover:underline">
              {plants.length > 0 ? "All plants" : "Add one"}
            </Link>
          </div>
          {due.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {plants.length > 0 ? "We'll tell you when one is thirsty." : "Add what you're growing and we'll remind you when to water it."}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {due.slice(0, 3).map((p) => {
                const name = p.nickname ?? p.product?.name ?? "Your plant";
                const late = -daysUntil(p.nextWaterAt!, now);
                return (
                  <li key={p.id} className="flex items-center gap-3.5 py-3">
                    <span className="relative size-14 shrink-0 overflow-hidden rounded-2xl bg-pn-sage-100">
                      {p.product?.media[0] ? <Image src={p.product.media[0].url} alt="" fill sizes="56px" className="object-cover" /> : <ImagePlaceholder label="Plant" compact />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold break-words">{name}</span>
                      <span className={late > 0 ? "block text-sm font-semibold text-pn-danger-ink" : "block text-sm text-muted-foreground"}>
                        {late > 0 ? `${many(late, "day")} late` : "Water today"}
                      </span>
                    </span>
                    <WaterButton plantId={p.id} name={name} />
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(({ href, icon: Icon, label, note }) => (
          <li key={href}>
            <Link href={href} className="pn-card flex h-full flex-col gap-4 p-4 transition-shadow hover:shadow-pn-sm">
              <span className="flex items-center justify-between">
                <Icon className="size-[1.375rem]" aria-hidden />
                <ChevronRight className="size-[1.125rem] text-muted-foreground" aria-hidden />
              </span>
              <span>
                <span className="block font-bold">{label}</span>
                <span className="block text-sm text-muted-foreground">{note}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      {/* The rest. On a wide screen the menu beside the page has these. */}
      <ul className="pn-card divide-y divide-border overflow-hidden md:hidden">
        {rows.map(({ href, icon: Icon, label, note }) => (
          <li key={href}>
            <Link href={href} className="flex min-h-15 items-center gap-3.5 px-4 py-2.5">
              <Icon className="size-5 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{label}</span>
                {note && <span className="block truncate text-sm text-muted-foreground">{note}</span>}
              </span>
              <ChevronRight className="size-[1.125rem] shrink-0 text-muted-foreground" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      <SignOutButton className="pt-2 md:hidden" />
    </div>
  );
}
