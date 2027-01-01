import { Column, Img, Row, Text } from "@react-email/components";
import { type EmailContact, BillRow, Block, ButtonLink, EmailShell, Paragraph, Steps, brand, formatRupees } from "./components";

export type OrderConfirmationProps = {
  customerName?: string | null;
  orderNumber: string;
  orderUrl: string;
  items: Array<{ name: string; quantity: number; lineTotal: number; image?: string | null }>;
  subtotal: number;
  /** What came off, each with its own name: an offer, a coupon, points. */
  discounts: Array<{ label: string; amount: number }>;
  deliveryFee: number;
  tax: number;
  total: number;
  /** The part a gift card covered. */
  giftCard: number;
  /** Still to be paid in cash at the door. 0 when everything is paid. */
  cashDue: number;
  /** Collected at this shop instead of delivered. */
  pickupAt?: string | null;
  address?: { name: string; lines: string[] } | null;
  steps: { labels: string[]; done: number } | null;
  contact: EmailContact;
};

export function OrderConfirmationEmail(o: OrderConfirmationProps) {
  const first = o.customerName?.trim().split(/\s+/)[0];
  return (
    <EmailShell
      contact={o.contact}
      preview={o.cashDue > 0 ? `${formatRupees(o.cashDue)} to pay on delivery. Here's what you ordered.` : `${formatRupees(o.total)} paid. Here's what you ordered.`}
      eyebrow={`Order ${o.orderNumber}`}
      heading="Your order is in"
    >
      <Paragraph>
        {first ? `Thanks, ${first}. ` : "Thanks. "}
        {o.pickupAt
          ? `You're collecting this at ${o.pickupAt}. Your 4-digit code is on the order page; show it at the counter.`
          : "We're getting it ready and will tell you when it leaves the nursery."}
      </Paragraph>

      {o.steps && <Steps {...o.steps} />}

      <Block title="What you ordered">
        {o.items.map((item, i) => (
          <Row key={`${item.name}-${i}`} style={{ marginBottom: "12px" }}>
            <Column style={{ width: "68px" }}>
              {item.image ? (
                <Img src={item.image} alt="" width="56" height="56" style={{ backgroundColor: brand.sage, borderRadius: "12px", objectFit: "cover" }} />
              ) : (
                <div style={{ backgroundColor: brand.sage, borderRadius: "12px", height: "56px", width: "56px" }} />
              )}
            </Column>
            <Column>
              <Text style={{ color: brand.charcoal, fontSize: "15px", fontWeight: 600, lineHeight: "21px", margin: 0 }}>{item.name}</Text>
              <Text style={{ color: brand.muted, fontSize: "14px", lineHeight: "20px", margin: 0 }}>Quantity {item.quantity}</Text>
            </Column>
            <Column align="right" style={{ color: brand.charcoal, fontSize: "15px", fontWeight: 600, paddingLeft: "12px", whiteSpace: "nowrap" }}>
              {formatRupees(item.lineTotal)}
            </Column>
          </Row>
        ))}
      </Block>

      <Block title="Bill">
        <BillRow label="Subtotal" value={formatRupees(o.subtotal)} />
        {o.discounts.map((d) => (
          <BillRow key={d.label} label={d.label} value={`−${formatRupees(d.amount)}`} />
        ))}
        {!o.pickupAt && <BillRow label="Delivery" value={o.deliveryFee === 0 ? "Free" : formatRupees(o.deliveryFee)} />}
        {o.tax > 0 && <BillRow label="Tax" value={formatRupees(o.tax)} />}
        <BillRow strong label="Total" value={formatRupees(o.total)} />
        {o.giftCard > 0 && <BillRow label="Paid by gift card" value={formatRupees(o.giftCard)} />}
        {o.cashDue > 0 ? (
          <BillRow label="To pay in cash on delivery" value={formatRupees(o.cashDue)} />
        ) : (
          o.total - o.giftCard > 0 && <BillRow label="Paid online" value={formatRupees(o.total - o.giftCard)} />
        )}
      </Block>

      {o.address && (
        <Block title="Delivering to">
          <Text style={{ color: brand.muted, fontSize: "14px", lineHeight: "22px", margin: 0 }}>
            <span style={{ color: brand.charcoal, fontWeight: 600 }}>{o.address.name}</span>
            {o.address.lines.map((line) => (
              <span key={line}>
                <br />
                {line}
              </span>
            ))}
          </Text>
        </Block>
      )}

      <ButtonLink href={o.orderUrl}>{o.pickupAt ? "See your order and code" : "Track your order"}</ButtonLink>
    </EmailShell>
  );
}

export default OrderConfirmationEmail;
