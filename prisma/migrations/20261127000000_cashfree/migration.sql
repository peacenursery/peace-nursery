-- Razorpay -> Cashfree. Renames keep any existing values; the signature
-- column goes (Cashfree payments are verified by asking Cashfree, not by a
-- client-side signature).
ALTER TABLE "Payment" RENAME COLUMN "razorpayOrderId" TO "gatewayOrderId";
ALTER TABLE "Payment" RENAME COLUMN "razorpayPaymentId" TO "gatewayPaymentId";
ALTER TABLE "Payment" DROP COLUMN "razorpaySignature";
CREATE UNIQUE INDEX "Payment_gatewayOrderId_key" ON "Payment"("gatewayOrderId");

ALTER TABLE "CashCollection" RENAME COLUMN "gatewayPaymentId" TO "gatewayOrderId";

CREATE UNIQUE INDEX "Refund_gatewayRefundId_key" ON "Refund"("gatewayRefundId");
