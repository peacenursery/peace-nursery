import { Resend } from "resend";
import { OrderConfirmationEmail } from "@/emails/order-confirmation";
import { PaymentReceiptEmail } from "@/emails/payment-receipt";
import { OrderStatusUpdateEmail } from "@/emails/order-status-update";
import { ContactInquiryEmail } from "@/emails/contact-inquiry";
import { SITE_URL, SUPPORT_EMAIL } from "@/lib/constants";

/**
 * Transactional email.
 *
 * Every function here is fire-and-forget from the caller's perspective: a
 * send that fails logs and returns, it never throws. An order that succeeded
 * with no receipt is a support ticket; an order rolled back because a mail
 * server hiccuped is lost revenue. The caller's work is always more important
 * than the notification about it.
 *
 * Without RESEND_API_KEY this falls back to logging, so local development and
 * any environment without mail configured still exercise the full code path
 * rather than silently skipping it.
 */

const FROM =
  process.env.EMAIL_FROM ?? "Peace Nursery <noreply@peacenursery.in>";

/** Reply-To / contact destination. Prefer EMAIL_REPLY_TO when set separately. */
const REPLY_TO = process.env.EMAIL_REPLY_TO ?? SUPPORT_EMAIL;

let client: Resend | null = null;
function resend(): Resend | null {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  // Read at call time, not module load — env may load after import.
  if (!client) client = new Resend(key);
  return client;
}

type SendArgs = {
  to: string;
  subject: string;
  react: React.ReactElement;
  /** Used only for the no-key log line, so it is obvious what would have sent. */
  label: string;
};

async function send({ to, subject, react, label }: SendArgs): Promise<void> {
  // .invalid can never receive mail (RFC 2606): the tests use it, and each try
  // would still count against the daily sending quota.
  const mailer = to.endsWith(".invalid") ? null : resend();

  if (!mailer) {
    console.log(`[EMAIL:dry-run] ${label} -> ${to} | ${subject}`);
    return;
  }

  try {
    const { error } = await mailer.emails.send({
      from: FROM,
      to,
      replyTo: REPLY_TO,
      subject,
      react,
    });
    if (error) {
      // Resend reports delivery problems in the payload rather than by
      // throwing, so this branch is the common failure, not the exception one.
      console.warn(`[EMAIL] ${label} to ${to} failed:`, error.message);
    }
  } catch (error) {
    console.warn(`[EMAIL] ${label} to ${to} threw:`, error);
  }
}

export async function sendOrderConfirmationEmail(args: {
  to: string;
  customerName?: string | null;
  orderNumber: string;
  orderId: string;
  total: number;
  deliveryFee: number;
  discount: number;
  items: Array<{
    name: string;
    variantName: string;
    quantity: number;
    lineTotal: number;
  }>;
  estimatedDelivery?: string;
}): Promise<void> {
  await send({
    to: args.to,
    subject: `Order confirmed — ${args.orderNumber}`,
    label: "order-confirmation",
    react: OrderConfirmationEmail({
      customerName: args.customerName,
      orderNumber: args.orderNumber,
      total: args.total,
      items: args.items,
      deliveryFee: args.deliveryFee,
      discount: args.discount,
      estimatedDelivery: args.estimatedDelivery,
      orderUrl: `${SITE_URL}/account/orders/${args.orderId}`,
    }),
  });
}

export async function sendPaymentReceiptEmail(args: {
  to: string;
  customerName?: string | null;
  orderNumber: string;
  orderId: string;
  amount: number;
  method?: string;
}): Promise<void> {
  await send({
    to: args.to,
    subject: `Payment receipt — ${args.orderNumber}`,
    label: "payment-receipt",
    react: PaymentReceiptEmail({
      customerName: args.customerName,
      orderNumber: args.orderNumber,
      amount: args.amount,
      method: args.method,
      paidAt: new Date(),
      orderUrl: `${SITE_URL}/account/orders/${args.orderId}`,
    }),
  });
}

export async function sendOrderStatusEmail(args: {
  to: string;
  customerName?: string | null;
  orderNumber: string;
  orderId: string;
  statusLabel: string;
  message: string;
}): Promise<void> {
  await send({
    to: args.to,
    subject: `Order ${args.orderNumber} is ${args.statusLabel}`,
    label: "order-status",
    react: OrderStatusUpdateEmail({
      customerName: args.customerName,
      orderNumber: args.orderNumber,
      statusLabel: args.statusLabel,
      message: args.message,
      orderUrl: `${SITE_URL}/account/orders/${args.orderId}`,
    }),
  });
}

/**
 * Customer → nursery inquiry from /contact.
 * Delivered TO support@; Reply-To is the customer so staff can answer in-thread.
 * Returns false when Resend rejects or is unconfigured (caller shows a soft error).
 */
export async function sendContactInquiryEmail(args: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<boolean> {
  const mailer = resend();
  const subject = `Contact: ${args.subject}`;

  if (!mailer) {
    console.log(
      `[EMAIL:dry-run] contact-inquiry -> ${REPLY_TO} | ${subject} | from=${args.email}`
    );
    return true;
  }

  try {
    const { error } = await mailer.emails.send({
      from: FROM,
      to: REPLY_TO,
      replyTo: args.email,
      subject,
      react: ContactInquiryEmail(args),
    });
    if (error) {
      console.warn(`[EMAIL] contact-inquiry failed:`, error.message);
      return false;
    }
    return true;
  } catch (error) {
    console.warn(`[EMAIL] contact-inquiry threw:`, error);
    return false;
  }
}

/**
 * A sign-in code (lib/sign-in-codes.ts). Unlike the order mail this one
 * throws: the person is waiting on the screen for it, and a silent failure
 * would leave them typing nothing.
 */
export async function sendSignInCodeEmail(to: string, code: string): Promise<void> {
  const mailer = resend();
  if (!mailer) throw new Error("Email sign-in is not set up here (RESEND_API_KEY missing)");
  const { error } = await mailer.emails.send({
    from: FROM,
    to,
    subject: `${code} is your Peace Nursery code`,
    text: `${code} is your Peace Nursery sign-in code. It works for 5 minutes.\n\nIf you didn't ask for it, ignore this email.`,
  });
  if (error) throw new Error(`Could not send the code: ${error.message}`);
}
