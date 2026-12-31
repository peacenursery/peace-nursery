import { verifyPayment } from "@/lib/actions/payments";
import type { PaymentInitResult } from "@/lib/confirm-payment";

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

/**
 * Cashfree's own window, over the page. It resolves when it closes: paid,
 * failed, or dismissed. Whatever it says, the server asks Cashfree before the
 * order is confirmed. "left": a method that had to leave the page comes back
 * to the order page by itself.
 */
export async function payInCashfreeWindow(
  payment: PaymentInitResult,
  onVerifying: () => void
): Promise<{ paidOrderId: string } | { left: true } | { error: string }> {
  await loadCashfreeScript();
  const outcome = await window.Cashfree!({ mode: payment.mode }).checkout({
    paymentSessionId: payment.paymentSessionId,
    redirectTarget: "_modal",
  });
  if (outcome.redirect) return { left: true };
  onVerifying();
  try {
    const verification = await verifyPayment({ orderId: payment.orderId });
    if (verification.success) return { paidOrderId: payment.orderId };
    return { error: outcome.error ? outcome.error.message || "Payment cancelled" : verification.error || "Payment could not be confirmed" };
  } catch {
    return { error: "Payment verification failed" };
  }
}
