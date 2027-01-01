import { EmailShell, Paragraph, ButtonLink, Steps } from "./components";

export type OrderStatusUpdateProps = {
  customerName?: string | null;
  orderNumber: string;
  statusLabel: string;
  message: string;
  orderUrl: string;
  /** Left out once the order is off the usual path: cancelled, refunded. */
  steps?: { labels: string[]; done: number } | null;
};

export function OrderStatusUpdateEmail({ customerName, orderNumber, statusLabel, message, orderUrl, steps }: OrderStatusUpdateProps) {
  const first = customerName?.trim().split(/\s+/)[0];
  return (
    <EmailShell preview={`Order ${orderNumber} ${message}`} eyebrow={`Order ${orderNumber}`} heading={`Your order is ${statusLabel}`}>
      <Paragraph>
        {first ? `Hi ${first}, your` : "Your"} order {message}
      </Paragraph>
      {steps && <Steps {...steps} />}
      <ButtonLink href={orderUrl}>See your order</ButtonLink>
    </EmailShell>
  );
}

export default OrderStatusUpdateEmail;
