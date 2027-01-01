import { BillRow, Block, ButtonLink, EmailShell, Paragraph, formatRupees } from "./components";

export type PaymentReceiptProps = {
  customerName?: string | null;
  orderNumber: string;
  amount: number;
  method?: string;
  paidAt: Date;
  orderUrl: string;
};

export function PaymentReceiptEmail({ customerName, orderNumber, amount, method, paidAt, orderUrl }: PaymentReceiptProps) {
  const first = customerName?.trim().split(/\s+/)[0];
  return (
    <EmailShell preview={`${formatRupees(amount)} received for ${orderNumber}`} eyebrow={`Order ${orderNumber}`} heading="Payment received">
      <Paragraph>{first ? `Thanks, ${first}. ` : "Thanks. "}Keep this as your receipt.</Paragraph>
      <Block title="Receipt">
        <BillRow label="Paid with" value={method ?? "Online payment"} />
        <BillRow label="Date" value={paidAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })} />
        <BillRow strong label="Amount" value={formatRupees(amount)} />
      </Block>
      <ButtonLink href={orderUrl}>See your order</ButtonLink>
    </EmailShell>
  );
}

export default PaymentReceiptEmail;
