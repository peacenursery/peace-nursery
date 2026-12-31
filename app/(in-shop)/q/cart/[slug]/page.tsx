export const dynamic = "force-dynamic";

import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, ScanLine, Store } from "lucide-react";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";
import { Qr } from "@/components/shared/qr";
import { Button } from "@/components/ui/button";
import { KeepFresh, PayForPickup, RetryShopCart, ShopCartLine } from "@/components/in-shop/scan-actions";
import { auth } from "@/lib/auth";
import { SITE_URL } from "@/lib/constants";
import { myShopCart } from "@/lib/in-shop";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Your cart in the shop" };

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

function Screen({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="mt-6 flex flex-col items-center rounded-2xl bg-pn-ivory px-6 py-10 text-center ring-1 ring-border">
      <span className="grid size-16 place-items-center rounded-full bg-pn-sage-100 text-pn-green-700 [&_svg]:size-7">{icon}</span>
      <h1 className="mt-5 text-2xl">{title}</h1>
      <div className="mt-2 w-full max-w-sm space-y-4 text-muted-foreground">{children}</div>
    </div>
  );
}

/** This phone's cart in one shop: pay at the counter with its code, or online and collect. */
export default async function ShopCartPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const shop = await prisma.outlet.findFirst({ where: { slug, status: "ACTIVE" }, select: { name: true, city: true } });
  if (!shop) notFound();
  const [cart, session] = await Promise.all([myShopCart(slug), auth()]);

  const banner = (
    <p className="flex items-center gap-2 rounded-xl bg-pn-forest-pine px-4 py-3 text-sm text-pn-neutral-0">
      <Store className="size-4 shrink-0" aria-hidden />
      <span>
        <strong>{shop.name}</strong>, {shop.city}
      </span>
    </p>
  );

  if (cart?.status === "BILLED" && cart.sale) {
    return (
      <>
        {banner}
        <Screen icon={<CheckCircle2 aria-hidden />} title={cart.sale.voidedAt ? "That bill was cancelled" : `Paid ${inr(Number(cart.sale.total))}`}>
          <p>
            {cart.sale.voidedAt
              ? `The counter cancelled bill CS-${cart.sale.number}. Ask them if that's a surprise.`
              : `Your bill is CS-${cart.sale.number}. Take your plants and enjoy them.`}
          </p>
          <p className="text-sm">Buying more? Scan the next QR to start a new cart.</p>
        </Screen>
      </>
    );
  }

  if (cart?.status === "ORDERED" && cart.order) {
    const mine = cart.order.userId === session?.user?.id;
    if (["PENDING", "CANCELLED"].includes(cart.order.status)) {
      return (
        <>
          {banner}
          <KeepFresh />
          <Screen icon={<Store aria-hidden />} title="The payment isn't finished">
            <p>If money left your account, wait a minute and this page will update. Otherwise open your cart and try again, or pay at the counter.</p>
            <RetryShopCart slug={slug} />
          </Screen>
        </>
      );
    }
    return (
      <>
        {banner}
        <Screen icon={<CheckCircle2 aria-hidden />} title={cart.order.status === "DELIVERED" ? "Collected" : "Paid online"}>
          <p>
            Order <span className="font-mono">{cart.order.orderNumber}</span>.{" "}
            {cart.order.status === "DELIVERED" ? "Enjoy your plants." : "Show the 4-digit code on your order page at the counter to collect it."}
          </p>
          {mine && (
            <Button size="lg" className="h-12 w-full" asChild>
              <Link href={`/account/orders/${cart.order.id}`}>Open my order</Link>
            </Button>
          )}
        </Screen>
      </>
    );
  }

  if (!cart || cart.lines.length === 0) {
    return (
      <>
        {banner}
        <Screen icon={<ScanLine aria-hidden />} title="Nothing here yet">
          <p>Open your phone&apos;s camera and point it at the QR on a plant or pot. A cart lasts 4 hours after the last thing you add.</p>
        </Screen>
      </>
    );
  }

  const total = Math.round(cart.lines.reduce((n, l) => n + l.price * l.quantity, 0) * 100) / 100;
  const blocked = cart.lines.some((l) => l.problem);

  return (
    <>
      {banner}
      <KeepFresh />
      <h1 className="mt-5 text-3xl">Your cart here</h1>
      <ul className="mt-4 divide-y divide-border rounded-2xl bg-pn-ivory ring-1 ring-border">
        {cart.lines.map((l) => (
          <li key={l.id} className="flex gap-3 p-4">
            <div className="relative size-16 shrink-0 overflow-hidden rounded-lg bg-pn-sage-100">
              {l.image ? <Image src={l.image} alt="" fill sizes="64px" className="object-cover" /> : <ImagePlaceholder label="Product photo" compact />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex justify-between gap-3">
                <p className="font-medium">
                  <Link href={`/q/${l.code}`} className="hover:underline">
                    {l.name}
                  </Link>
                  <span className="block text-sm font-normal text-muted-foreground">
                    {l.size} · {inr(l.price)} each
                  </span>
                </p>
                <p className="font-semibold tabular-nums">{inr(l.price * l.quantity)}</p>
              </div>
              {l.problem && <p className="mt-1 text-sm font-medium text-destructive">{l.problem}</p>}
              <div className="mt-2">
                <ShopCartLine slug={slug} itemId={l.id} name={l.name} quantity={l.quantity} available={l.available} />
              </div>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 flex items-baseline justify-between px-1">
        <span className="text-muted-foreground">Total</span>
        <span className="text-3xl font-bold tabular-nums">{inr(total)}</span>
      </p>

      <section className="mt-6 rounded-2xl bg-pn-ivory p-5 text-center ring-1 ring-border">
        <h2 className="text-lg">Pay at the counter</h2>
        <p className="mt-1 text-sm text-muted-foreground">Show this to the cashier. Cash, UPI or card.</p>
        <Qr
          value={`${SITE_URL}/outlet/${slug}/sales?cart=${cart.code}`}
          label={`QR of cart code ${cart.code}`}
          className="mx-auto mt-4 w-48 [&_svg]:h-auto [&_svg]:w-full"
        />
        <p className="mt-2 font-mono text-3xl font-semibold tracking-[0.25em]" aria-label={`Cart code ${cart.code.split("").join(" ")}`}>
          {cart.code}
        </p>
      </section>

      <section className="mt-4 rounded-2xl bg-pn-ivory p-5 ring-1 ring-border">
        <h2 className="text-lg">Or pay online and collect here</h2>
        <p className="mt-1 mb-4 text-sm text-muted-foreground">
          We keep it aside, and you show a 4-digit code at the counter. Coupons and points don&apos;t apply to shop prices.
        </p>
        {blocked ? (
          <p className="text-sm font-medium text-destructive">Change the items marked above first.</p>
        ) : session?.user ? (
          <PayForPickup slug={slug} total={total} label={`Pay ${inr(total)} online`} />
        ) : (
          <Button size="lg" variant="outline" className="h-12 w-full" asChild>
            <Link href={`/auth/login?next=${encodeURIComponent(`/q/cart/${slug}`)}`}>Sign in to pay {inr(total)}</Link>
          </Button>
        )}
      </section>
    </>
  );
}
