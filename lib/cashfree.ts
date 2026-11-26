import "server-only";
import crypto from "crypto";

/**
 * Cashfree Payments (PG API, version below). Plain fetch: four endpoints
 * don't need the SDK. Keys are read on each call, not at import, so
 * `next build` can load this module without payment keys.
 *
 * Amounts: Cashfree speaks rupees (a number with two decimals); the app
 * speaks paise. Convert only through `rupeesOf` / `paiseOf`.
 */
const API_VERSION = "2023-08-01";

export const cashfreeMode = (): "sandbox" | "production" =>
  process.env.CASHFREE_ENV === "production" ? "production" : "sandbox";

const baseUrl = () => (cashfreeMode() === "production" ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg");

export const rupeesOf = (paise: number) => Math.round(paise) / 100;
export const paiseOf = (rupees: number | string) => Math.round(Number(rupees) * 100);

/** Cashfree's own error text, so a refused refund or link says why. */
export class CashfreeError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message);
  }
}

async function call<T>(method: "GET" | "POST" | "PATCH", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${baseUrl()}${path}`, {
    method,
    headers: {
      "x-client-id": process.env.CASHFREE_APP_ID ?? "",
      "x-client-secret": process.env.CASHFREE_SECRET_KEY ?? "",
      "x-api-version": API_VERSION,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as T & { message?: string; code?: string };
  if (!res.ok) throw new CashfreeError(json.message ?? `Cashfree ${method} ${path} failed (${res.status})`, res.status, json.code);
  return json;
}

// ─── Orders ──────────────────────────────────

/** ACTIVE: open, not paid yet. PAID: money in. EXPIRED / TERMINATED: closed unpaid. */
export type CashfreeOrder = {
  order_id: string;
  cf_order_id: string | number;
  order_amount: number;
  order_status: "ACTIVE" | "PAID" | "EXPIRED" | "TERMINATED" | "TERMINATION_REQUESTED";
  payment_session_id: string;
};

export type CashfreePayment = {
  cf_payment_id: string | number;
  payment_status: "SUCCESS" | "NOT_ATTEMPTED" | "FAILED" | "USER_DROPPED" | "VOID" | "CANCELLED" | "PENDING";
  payment_amount: number;
  /** upi, credit_card, debit_card, net_banking, wallet, pay_later, cardless_emi, ... */
  payment_group?: string;
};

/** Cashfree wants a 10-digit Indian mobile; the app stores +91 numbers. */
const tenDigits = (phone?: string | null) => (phone ?? "").replace(/\D/g, "").slice(-10);

export function createCashfreeOrder(input: {
  orderId: string;
  amountPaise: number;
  customer: { id: string; phone?: string | null; name?: string | null; email?: string | null };
  note?: string;
  /** ISO time; Cashfree needs it at least 15 minutes ahead. */
  expiresAt?: Date;
  /** Where Cashfree sends the customer back after a redirect-based method (HTTPS only). */
  returnUrl?: string;
}) {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const https = site.startsWith("https://");
  return call<CashfreeOrder>("POST", "/orders", {
    order_id: input.orderId,
    order_amount: rupeesOf(input.amountPaise),
    order_currency: "INR",
    customer_details: {
      customer_id: input.customer.id.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 50),
      customer_phone: tenDigits(input.customer.phone),
      ...(input.customer.name ? { customer_name: input.customer.name.slice(0, 100) } : {}),
      ...(input.customer.email ? { customer_email: input.customer.email } : {}),
    },
    order_meta: {
      // Cashfree refuses non-HTTPS URLs; locally the webhook is configured in
      // the dashboard (or not at all) and the modal never redirects.
      ...(https && input.returnUrl ? { return_url: input.returnUrl } : {}),
      ...(https ? { notify_url: `${site}/api/cashfree/webhook` } : {}),
    },
    ...(input.expiresAt ? { order_expiry_time: input.expiresAt.toISOString() } : {}),
    ...(input.note ? { order_note: input.note.slice(0, 200) } : {}),
  });
}

export const getCashfreeOrder = (orderId: string) => call<CashfreeOrder>("GET", `/orders/${encodeURIComponent(orderId)}`);

export const getCashfreePayments = (orderId: string) =>
  call<CashfreePayment[]>("GET", `/orders/${encodeURIComponent(orderId)}/payments`);

/** Closes an unpaid order so it can't be paid any more. */
export const terminateCashfreeOrder = (orderId: string) =>
  call<CashfreeOrder>("PATCH", `/orders/${encodeURIComponent(orderId)}`, { order_status: "TERMINATED" });

/**
 * Whether an order has the money, and the successful payment behind it.
 * Always asked of Cashfree, never taken from the browser or a phone.
 */
export async function cashfreeOrderPaid(orderId: string, duePaise: number) {
  const order = await getCashfreeOrder(orderId);
  if (order.order_status !== "PAID" || paiseOf(order.order_amount) < duePaise) return { paid: false as const, order };
  const payments = await getCashfreePayments(orderId);
  const payment = payments.find((p) => p.payment_status === "SUCCESS");
  return payment ? { paid: true as const, order, payment } : { paid: false as const, order };
}

/**
 * A UPI QR for an order (Cashfree "Order Pay", UPI channel qrcode): any UPI
 * app can scan it. Returns a data: URL of the PNG. Needs Order Pay enabled
 * on the Cashfree account.
 */
export async function cashfreeUpiQr(paymentSessionId: string): Promise<string> {
  const res = await call<{ data?: { payload?: { qrcode?: string } } }>("POST", "/orders/sessions", {
    payment_session_id: paymentSessionId,
    payment_method: { upi: { channel: "qrcode" } },
  });
  const qr = res.data?.payload?.qrcode;
  if (!qr) throw new CashfreeError("Cashfree did not return a QR code", 502);
  return qr.startsWith("data:") ? qr : `data:image/png;base64,${qr}`;
}

// ─── Refunds ─────────────────────────────────

/** Refunds part of a paid order. `refundId` is ours (the Refund row), so a retry can't refund twice. */
export const refundCashfreeOrder = (orderId: string, input: { refundId: string; amountPaise: number; note: string }) =>
  call<{ cf_refund_id: string | number; refund_id: string; refund_status: string }>(
    "POST",
    `/orders/${encodeURIComponent(orderId)}/refunds`,
    { refund_id: input.refundId, refund_amount: rupeesOf(input.amountPaise), refund_note: input.note.slice(0, 100) }
  );

// ─── Payment links ───────────────────────────

/** ACTIVE: open. PAID: money in. PARTIALLY_PAID, EXPIRED, CANCELLED. */
export type CashfreeLink = {
  link_id: string;
  link_url: string;
  link_status: "ACTIVE" | "PAID" | "PARTIALLY_PAID" | "EXPIRED" | "CANCELLED";
  link_amount: number;
  link_amount_paid: number;
};

export function createCashfreeLink(input: {
  linkId: string;
  amountPaise: number;
  purpose: string;
  customer: { phone?: string | null; name?: string | null; email?: string | null };
  notes?: Record<string, string>;
}) {
  return call<CashfreeLink>("POST", "/links", {
    link_id: input.linkId.slice(0, 50),
    link_amount: rupeesOf(input.amountPaise),
    link_currency: "INR",
    link_purpose: input.purpose.slice(0, 500),
    customer_details: {
      customer_phone: tenDigits(input.customer.phone),
      ...(input.customer.name ? { customer_name: input.customer.name } : {}),
      ...(input.customer.email ? { customer_email: input.customer.email } : {}),
    },
    link_notify: { send_sms: true, send_email: !!input.customer.email },
    link_partial_payments: false,
    ...(input.notes ? { link_notes: input.notes } : {}),
  });
}

export const getCashfreeLink = (linkId: string) => call<CashfreeLink>("GET", `/links/${encodeURIComponent(linkId)}`);

export const cancelCashfreeLink = (linkId: string) =>
  call<CashfreeLink>("POST", `/links/${encodeURIComponent(linkId)}/cancel`);

/** The paid order behind a link: what a refund goes against. */
export async function cashfreeLinkPaidOrder(linkId: string): Promise<string | undefined> {
  const orders = await call<Array<{ order_id: string; order_status: string }>>(
    "GET",
    `/links/${encodeURIComponent(linkId)}/orders`
  );
  return orders.find((o) => o.order_status === "PAID")?.order_id;
}

// ─── Webhooks ────────────────────────────────

/**
 * Cashfree signs `timestamp + raw body` with the secret key (HMAC-SHA256,
 * base64). Constant-time compare; a malformed signature is a plain false.
 */
export function verifyCashfreeWebhook(rawBody: string, timestamp: string, signature: string): boolean {
  const secret = process.env.CASHFREE_SECRET_KEY;
  if (!secret) return false;
  const expected = Buffer.from(crypto.createHmac("sha256", secret).update(timestamp + rawBody).digest("base64"));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}
