export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getCart } from "@/lib/actions/cart";
import { buyLines } from "@/lib/cart-context";
import { cartLinesSchema } from "@/lib/validation/checkout";
import { calculateCartTotal, calculateCartTotalForAddress } from "@/lib/actions/commerce";
import { getCurrentUser } from "@/lib/actions/users";
import { resolveCustomerLocation } from "@/lib/location";
import { CheckoutClient } from "@/components/customer/checkout-client";
import { SectionLoader } from "@/components/ui/loaders";
import { TrackOnMount } from "@/components/customer/track";
import { toCheckoutData } from "@/lib/checkout-data";

export const metadata = { title: "Checkout" };

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ coupon?: string; buy?: string; guest?: string }>;
}) {
  const [session, { coupon, buy: rawBuy, guest }] = await Promise.all([auth(), searchParams]);
  // "Buy now" brings its own line; without it this is the cart's checkout.
  const buy = cartLinesSchema.safeParse(rawBuy).data;
  if (rawBuy && !buy) redirect("/shop");

  if (!session?.user) {
    const query = new URLSearchParams({ ...(buy ? { buy } : {}), ...(coupon ? { coupon } : {}), ...(guest ? { guest } : {}) });
    redirect(`/auth/login?next=${encodeURIComponent(query.size ? `/checkout?${query}` : "/checkout")}`);
  }

  // Just signed in with a cart still in the browser: GuestCartMerge, in the
  // layout, moves it to the account and comes back without `guest`.
  if (guest) return <SectionLoader label="Bringing your cart over" />;

  // The items and the customer's addresses don't depend on each other.
  const [items, user, at] = await Promise.all([
    buy ? buyLines(buy) : getCart().then((cart) => cart?.items ?? []),
    getCurrentUser(),
    resolveCustomerLocation(),
  ]);
  if (items.length === 0) redirect(buy ? "/shop" : "/cart");

  const addresses = (user?.addresses ?? []).map((a) => ({
    id: a.id,
    label: a.label,
    name: a.name,
    phone: a.phone,
    addressLine1: a.addressLine1,
    addressLine2: a.addressLine2,
    city: a.city,
    state: a.state,
    pincode: a.pincode,
    isDefault: a.isDefault,
  }));

  // Quote for the address that will actually be pre-selected in the UI
  // (default address, else the first one) — not the browsing cookie — so
  // the very first render already shows the fee createOrder will charge.
  // checkout-client.tsx re-quotes again whenever the customer picks a
  // different address.
  const initialAddressId =
    addresses.find((a) => a.isDefault)?.id ?? addresses[0]?.id;
  const checkout = initialAddressId
    ? await calculateCartTotalForAddress(initialAddressId, coupon, undefined, buy)
    : await calculateCartTotal(coupon, undefined, buy);

  const subtotal =
    checkout?.subtotal ??
    items.reduce(
      (sum, item) => sum + Number(item.variant.price) * item.quantity,
      0
    );

  const serializedItems = items.map((item) => ({
    id: item.id,
    variantId: item.variantId,
    quantity: item.quantity,
    variant: {
      name: item.variant.name,
      price: String(item.variant.price),
      product: {
        name: item.variant.product.name,
        media: item.variant.product.media.map((m) => ({ url: m.url })),
      },
    },
  }));

  const checkoutData = toCheckoutData(checkout, subtotal);

  return (
    // Guide §15: checkout is the calmest page on the site. No promotions, no
    // cross-sell, no banner — just the three things being confirmed.
    <section className="pn-section-tight">
      {/* Skipping the cart still counts as choosing something, or the funnel
          would show more checkouts than carts. */}
      {buy && <TrackOnMount name="ADD_TO_CART" />}
      <TrackOnMount name="BEGIN_CHECKOUT" />
      <div className="pn-container">
        <h1>
          Secure checkout
        </h1>
        <p className="mt-2 text-muted-foreground">
          Almost there. Check the details below.
        </p>
        <div className="mt-10">
          <CheckoutClient
            addresses={addresses}
            items={serializedItems}
            checkout={checkoutData}
            couponCode={coupon}
            buy={buy}
            initialAddressId={initialAddressId}
            addressDefaults={{ name: user?.name ?? "", phone: user?.phone ?? "", lat: at?.lat, lng: at?.lng }}
          />
        </div>
      </div>
    </section>
  );
}
