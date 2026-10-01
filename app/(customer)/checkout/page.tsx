export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getCart } from "@/lib/actions/cart";
import { calculateCartTotal, calculateCartTotalForAddress } from "@/lib/actions/commerce";
import { getCurrentUser } from "@/lib/actions/users";
import { CheckoutClient } from "@/components/customer/checkout-client";

export const metadata = { title: "Checkout" };

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ coupon?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  // The cart and the customer's addresses don't depend on each other.
  const [cart, user, { coupon }] = await Promise.all([
    getCart(),
    getCurrentUser(),
    searchParams,
  ]);
  const items = cart?.items ?? [];
  if (items.length === 0) redirect("/cart");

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
    ? await calculateCartTotalForAddress(initialAddressId, coupon)
    : await calculateCartTotal(coupon);

  const subtotal =
    checkout?.subtotal ??
    items.reduce(
      (sum, item) => sum + Number(item.variant.price) * item.quantity,
      0
    );

  const serializedItems = items.map((item) => ({
    id: item.id,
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

  const checkoutData = {
    subtotal,
    promotionDiscount: checkout?.promotionDiscount ?? 0,
    couponDiscount: checkout?.couponDiscount ?? 0,
    pointsRedeemed: checkout?.pointsRedeemed ?? 0,
    pointsDiscount: checkout?.pointsDiscount ?? 0,
    maxRedeemablePoints: checkout?.maxRedeemablePoints ?? 0,
    pointsBalance: checkout?.pointsBalance ?? 0,
    deliveryFee: checkout?.deliveryFee ?? 0,
    freeDelivery: checkout?.freeDelivery ?? false,
    grandTotal: checkout?.grandTotal ?? subtotal,
    couponCode: checkout?.couponCode,
  };

  return (
    // Guide §15: checkout is the calmest page on the site. No promotions, no
    // cross-sell, no banner — just the three things being confirmed.
    <section className="pn-section-tight">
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
            initialAddressId={initialAddressId}
          />
        </div>
      </div>
    </section>
  );
}
