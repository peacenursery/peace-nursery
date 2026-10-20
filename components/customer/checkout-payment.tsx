"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { initiatePayment, verifyPayment } from "@/lib/actions/payments";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ButtonSpinner, FullPageLoader } from "@/components/ui/loaders";

declare global {
  interface Window {
    Razorpay: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, handler: () => void) => void;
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

function loadRazorpayScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window !== "undefined" && window.Razorpay) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Razorpay SDK"));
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

      await loadRazorpayScript();

      const options: Record<string, unknown> = {
        key: result.key,
        amount: result.amount,
        currency: result.currency,
        name: "Peace Nursery",
        description: result.orderNumber,
        order_id: result.razorpayOrderId,
        prefill: {
          name: result.customerName,
          email: result.customerEmail,
          contact: result.customerPhone,
        },
        theme: { color: "#245C45" },
        handler: async (response: {
          razorpay_payment_id: string;
          razorpay_order_id: string;
          razorpay_signature: string;
        }) => {
          setVerifying(true);
          try {
            const verification = await verifyPayment({
              razorpayPaymentId: response.razorpay_payment_id,
              razorpayOrderId: response.razorpay_order_id,
              razorpaySignature: response.razorpay_signature,
            });

            if (verification.success) {
              router.push(`/order-confirmation/${verification.orderId}`);
            } else {
              toast.error(verification.error || "Payment verification failed");
              setLoading(false);
              setVerifying(false);
            }
          } catch {
            toast.error("Payment verification failed");
            setLoading(false);
            setVerifying(false);
          }
        },
        modal: {
          ondismiss: () => {
            toast.info("Payment cancelled");
            setLoading(false);
            setVerifying(false);
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.open();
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
