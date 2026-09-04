import { EmailShell, Paragraph, ButtonLink } from "./components";

export type OrderStatusUpdateProps = {
  customerName?: string | null;
  orderNumber: string;
  statusLabel: string;
  message: string;
  orderUrl: string;
};

export function OrderStatusUpdateEmail({
  customerName,
  orderNumber,
  statusLabel,
  message,
  orderUrl,
}: OrderStatusUpdateProps) {
  return (
    <EmailShell
      preview={`Order ${orderNumber} is ${statusLabel}`}
      heading={`Your order is ${statusLabel}`}
    >
      <Paragraph>
        {customerName ? `Hi ${customerName}, ` : ""}
        order <strong>{orderNumber}</strong> {message}
      </Paragraph>

      <ButtonLink href={orderUrl}>Track your order</ButtonLink>
    </EmailShell>
  );
}

export default OrderStatusUpdateEmail;
