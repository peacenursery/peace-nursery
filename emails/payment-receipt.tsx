import { EmailShell, Paragraph, Muted, ButtonLink, formatRupees } from "./components";

export type PaymentReceiptProps = {
  customerName?: string | null;
  orderNumber: string;
  amount: number;
  method?: string;
  paidAt: Date;
  orderUrl: string;
};

export function PaymentReceiptEmail({
  customerName,
  orderNumber,
  amount,
  method,
  paidAt,
  orderUrl,
}: PaymentReceiptProps) {
  return (
    <EmailShell
      preview={`Payment received for ${orderNumber}`}
      heading="Payment received"
    >
      <Paragraph>
        {customerName ? `Thanks, ${customerName}. ` : "Thanks. "}
        We&apos;ve received {formatRupees(amount)} for order{" "}
        <strong>{orderNumber}</strong>.
      </Paragraph>

      <Muted>Paid via {method ?? "online payment"}</Muted>
      <Muted>
        {paidAt.toLocaleString("en-IN", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "Asia/Kolkata",
        })}
      </Muted>

      <Paragraph>
        Keep this as your receipt. Your order details are always available in
        your account.
      </Paragraph>

      <ButtonLink href={orderUrl}>View order</ButtonLink>
    </EmailShell>
  );
}

export default PaymentReceiptEmail;
