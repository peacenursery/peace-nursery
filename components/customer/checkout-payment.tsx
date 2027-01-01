"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { initiatePayment } from "@/lib/actions/payments";
import { payInCashfreeWindow } from "@/lib/cashfree-window";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ButtonSpinner, FullPageLoader } from "@/components/ui/loaders";

interface CheckoutPaymentProps {
  addressId: string | null;
  couponCode?: string;
  /** "Buy now": order this line, not the cart. */
  buy?: string;
  /** Points the server confirmed can be spent on this cart. */
  redeemPoints?: number;
  /** Gift card code to put towards the bill. */
  giftCardCode?: string;
  disabled?: boolean;
  total: number;
  paymentMethod?: "ONLINE" | "COD";
  /** The total moved under the customer: re-quote so they see the new one. */
  onPriceChanged?: () => void;
}

const formatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function CheckoutPayment({
  addressId,
  couponCode,
  buy,
  redeemPoints,
  giftCardCode,
  disabled,
  total,
  paymentMethod = "ONLINE",
  onPriceChanged,
}: CheckoutPaymentProps) {
  const cod = paymentMethod === "COD";
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);

  async function handlePay() {
    if (!addressId) {
      toast.error("Please select a delivery address");
      return;
    }

    setLoading(true);

    try {
      // Only send fields that are set — passing `undefined` serialises as
      // `$undefined` and Zod 4 rejects omitted optional keys as nonoptional.
      const result = await initiatePayment({
        addressId,
        ...(couponCode ? { couponCode } : {}),
        ...(buy ? { buy } : {}),
        ...(redeemPoints ? { redeemPoints } : {}),
        ...(giftCardCode ? { giftCardCode } : {}),
        ...(cod ? { paymentMethod } : {}),
        expectedTotal: total,
      });

      if ("error" in result) {
        toast.error(result.error);
        if (result.priceChanged) onPriceChanged?.();
        else router.refresh();
        setLoading(false);
        return;
      }

      // A gift card covered the whole bill, or it's cash on delivery: nothing
      // to charge now — the server already confirmed the order.
      if (result.fullySettled) {
        router.push(`/order-confirmation/${result.orderId}`);
        return;
      }

      const paid = await payInCashfreeWindow(result, () => setVerifying(true));
      if ("left" in paid) return;
      if ("paidOrderId" in paid) {
        router.push(`/order-confirmation/${paid.paidOrderId}`);
        return;
      }
      toast.error(paid.error);
      setLoading(false);
      setVerifying(false);
    } catch {
      toast.error("Unable to initiate payment. Please try again.");
      setLoading(false);
    }
  }

  return (
    <>
      {loading && (
        <FullPageLoader
          label={verifying ? "Confirming payment" : cod ? "Placing order" : "Opening payment"}
        />
      )}
      <Button
        className="w-full"
        size="lg"
        disabled={disabled || loading}
        aria-busy={loading}
        onClick={handlePay}
      >
        <ButtonSpinner pending={loading} />
        {loading
          ? verifying
            ? "Confirming payment…"
            : cod
              ? "Placing order…"
              : "Opening payment…"
          : cod
            ? `Place order · ${formatter.format(total)} on delivery`
            : `Pay ${formatter.format(total)}`}
      </Button>
    </>
  );
}
