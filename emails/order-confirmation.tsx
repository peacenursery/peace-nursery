import { Section, Text } from "@react-email/components";
import {
  EmailShell,
  Paragraph,
  Muted,
  ButtonLink,
  formatRupees,
  brand,
} from "./components";

export type OrderConfirmationProps = {
  customerName?: string | null;
  orderNumber: string;
  total: number;
  items: Array<{ name: string; variantName: string; quantity: number; lineTotal: number }>;
  deliveryFee: number;
  discount: number;
  orderUrl: string;
  estimatedDelivery?: string;
};

export function OrderConfirmationEmail({
  customerName,
  orderNumber,
  total,
  items,
  deliveryFee,
  discount,
  orderUrl,
  estimatedDelivery,
}: OrderConfirmationProps) {
  return (
    <EmailShell
      preview={`Order ${orderNumber} confirmed`}
      heading="Your order is confirmed"
    >
      <Paragraph>
        {customerName ? `Thanks, ${customerName}. ` : "Thanks. "}
        We&apos;ve got order <strong>{orderNumber}</strong> and we&apos;re
        getting it ready.
      </Paragraph>

      {estimatedDelivery && <Paragraph>{estimatedDelivery}</Paragraph>}

      <Section style={{ margin: "20px 0" }}>
        {items.map((item, i) => (
          <Text
            key={`${item.name}-${i}`}
            style={{
              color: brand.charcoal,
              fontSize: "14px",
              lineHeight: "22px",
              margin: "0 0 6px",
            }}
          >
            {item.quantity} × {item.name}
            {item.variantName ? ` (${item.variantName})` : ""} —{" "}
            {formatRupees(item.lineTotal)}
          </Text>
        ))}
      </Section>

      {discount > 0 && <Muted>Discount applied: −{formatRupees(discount)}</Muted>}
      <Muted>
        Delivery: {deliveryFee === 0 ? "Free" : formatRupees(deliveryFee)}
      </Muted>

      <Text
        style={{
          color: brand.forestPine,
          fontSize: "17px",
          fontWeight: 600,
          margin: "12px 0 0",
        }}
      >
        Total paid: {formatRupees(total)}
      </Text>

      <ButtonLink href={orderUrl}>Track your order</ButtonLink>
    </EmailShell>
  );
}

export default OrderConfirmationEmail;
