export interface EmailPayload {
  to: string;
  subject: string;
  template: string;
  data: Record<string, unknown>;
}

export async function sendEmail(payload: EmailPayload): Promise<void> {
  console.log(
    `[EMAIL] To: ${payload.to} | Subject: ${payload.subject} | Template: ${payload.template}`
  );
}

export async function sendOrderConfirmationEmail(
  email: string,
  orderNumber: string,
  total: number
) {
  await sendEmail({
    to: email,
    subject: `Order Confirmed — ${orderNumber}`,
    template: "order-confirmation",
    data: { orderNumber, total },
  });
}

export async function sendOrderStatusEmail(
  email: string,
  orderNumber: string,
  status: string
) {
  await sendEmail({
    to: email,
    subject: `Order ${orderNumber} — ${status}`,
    template: "order-status",
    data: { orderNumber, status },
  });
}

export async function sendPaymentReceiptEmail(
  email: string,
  orderNumber: string,
  amount: number,
  method?: string
) {
  await sendEmail({
    to: email,
    subject: `Payment Receipt — ${orderNumber}`,
    template: "payment-receipt",
    data: { orderNumber, amount, method: method ?? "Online" },
  });
}
