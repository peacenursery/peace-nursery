"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { initiatePayment, verifyPayment } from "@/lib/actions/payments";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ButtonSpinner, FullPageLoader } from "@/components/ui/loaders";

/** What Cashfree's checkout resolves with once its window closes. */
type CashfreeCheckoutResult = {
  error?: { message?: string };
  redirect?: boolean;
  paymentDetails?: { paymentMessage?: string };
};

declare global {
  interface Window {
    Cashfree?: (options: { mode: "sandbox" | "production" }) => {
      checkout: (options: { paymentSessionId: string; redirectTarget: "_modal" | "_self" }) => Promise<CashfreeCheckoutResult>;
    };
  }
}

interface CheckoutPaymentProps {
  addressId: string | null;
  couponCode?: string;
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

function loadCashfreeScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window !== "undefined" && window.Cashfree) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Cashfree SDK"));
    document.head.appendChild(script);
  });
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

      await loadCashfreeScript();
      const cashfree = window.Cashfree!({ mode: result.mode });
      // Cashfree's own window, over the page. It resolves when it closes:
      // paid, failed, or dismissed. Whatever it says, the server asks
      // Cashfree before the order is confirmed.
      const outcome = await cashfree.checkout({
        paymentSessionId: result.paymentSessionId,
        redirectTarget: "_modal",
      });
      // A method that had to leave the page comes back to the order page.
      if (outcome.redirect) return;

      setVerifying(true);
      try {
        const verification = await verifyPayment({ orderId: result.orderId });
        if (verification.success) {
          router.push(`/order-confirmation/${verification.orderId}`);
          return;
        }
        toast.error(
          outcome.error
            ? outcome.error.message || "Payment cancelled"
            : verification.error || "Payment could not be confirmed"
        );
      } catch {
        toast.error("Payment verification failed");
      }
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
