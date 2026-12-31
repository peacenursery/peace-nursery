import "server-only";
import { prisma } from "@/lib/prisma";
import { formatINR, toPaise } from "@/lib/commerce/money";
import { productHistory } from "@/lib/product-history";
import { DELIVERY_STATUS_LABELS, LEDGER_KIND_LABELS, LEDGER_KINDS as L, SELL_CHANNEL_LABELS, WITHDRAWAL_METHODS } from "@/lib/constants";
import { STOCK_MOVE_KINDS as M } from "@/lib/stock-ledger";

/**
 * The admin detail pages' activity timelines (order, customer, rider,
 * outlet): one row shape, built from rows that already exist — status
 * events, the audit log, and the timestamps on deliveries, payments and the
 * rest. Nothing here is stored; nothing is invented.
 */
export type ActivityKind =
  | "order"
  | "status"
  | "payment"
  | "refund"
  | "cash"
  | "delivery"
  | "delivered"
  | "failed"
  | "closed"
  | "complaint"
  | "ticket"
  | "review"
  | "points"
  | "signin"
  | "money"
  | "approval"
  | "price"
  | "stock"
  | "people"
  | "audit";

export type Change = { label: string; from: string | null; to: string | null };

/** The filter chips on a timeline, and what each one shows. */
export const ACTIVITY_GROUPS: Record<string, { label: string; kinds: ActivityKind[] }> = {
  orders: { label: "Orders", kinds: ["order", "status", "delivery", "delivered", "failed", "closed", "complaint"] },
  money: { label: "Money", kinds: ["money", "payment", "refund", "cash"] },
  prices: { label: "Prices", kinds: ["price"] },
  stock: { label: "Stock", kinds: ["stock"] },
  approvals: { label: "Approvals", kinds: ["approval"] },
  people: { label: "Team", kinds: ["people"] },
  other: { label: "Other changes", kinds: ["audit", "review", "ticket", "points", "signin"] },
};

/** One group of a timeline (`?show=`), and the chips that have anything behind them. */
export function filterActivity(items: Activity[], show: unknown) {
  const options = Object.entries(ACTIVITY_GROUPS)
    .map(([value, g]) => ({ value, label: g.label, count: items.filter((a) => g.kinds.includes(a.kind)).length }))
    .filter((o) => o.count > 0);
  const active = typeof show === "string" && Object.hasOwn(ACTIVITY_GROUPS, show) ? show : undefined;
  return { options, active, items: active ? items.filter((a) => ACTIVITY_GROUPS[active].kinds.includes(a.kind)) : items };
}

export type Activity = {
  id: string;
  at: Date;
  kind: ActivityKind;
  who: string;
  what: string;
  href?: string;
  /** Old value and new value, when it changed one. */
  changes?: Change[];
};

/** Newest first, capped: the timelines show the latest 50. */
export function newestFirst(items: Activity[], cap = 50) {
  return items.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, cap);
}

/**
 * Display names for the people rows point at. AuditLog.actor is an email
 * (or a user id when the session had none, or "system"); status events and
 * withdrawals hold user ids. One query for the lot.
 */
export async function actorNames(keys: Array<string | null | undefined>) {
  const list = [...new Set(keys.filter((k): k is string => !!k && k !== "system"))];
  const users = list.length
    ? await prisma.user.findMany({
        where: { OR: [{ id: { in: list } }, { email: { in: list } }] },
        select: { id: true, name: true, email: true },
      })
    : [];
  const names = new Map<string, string>();
  for (const u of users) {
    const name = u.name ?? u.email ?? "A user";
    names.set(u.id, name);
    if (u.email) names.set(u.email, name);
  }
  return (key: string | null | undefined) =>
    !key || key === "system" ? "System" : (names.get(key) ?? (key.includes("@") ? key : "A removed user"));
}

/** Audit rows about any of these records, newest first. */
export function auditFor(resourceIds: string[], take = 50) {
  if (resourceIds.length === 0) return Promise.resolve([]);
  return prisma.auditLog.findMany({
    where: { resourceId: { in: [...new Set(resourceIds)] } },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, actor: true, action: true, resource: true, resourceId: true, oldData: true, newData: true, createdAt: true },
  });
}

export type AuditRow = Awaited<ReturnType<typeof auditFor>>[number];

type Data = Record<string, unknown>;
const dataOf = (v: unknown): Data => (v && typeof v === "object" && !Array.isArray(v) ? (v as Data) : {});
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
const money = (v: unknown) => (typeof v === "number" ? formatINR(toPaise(Math.abs(v))) : "some money");

/** Fields worth showing as "old → new", and how they read. Anything else in an audit row stays out. */
const FIELDS: Record<string, { label: string; show?: (v: unknown) => string }> = {
  status: { label: "Status", show: (v) => sentence(words(String(v))) },
  listingStatus: { label: "Status", show: (v) => sentence(words(String(v))) },
  name: { label: "Name" },
  phone: { label: "Phone" },
  price: { label: "Price", show: money },
  supplyPrice: { label: "Supply price", show: money },
  commissionRate: { label: "Commission", show: (v) => `${v}%` },
  available: { label: "Free to sell" },
  prepDays: { label: "Days to prepare" },
  type: { label: "Type", show: (v) => (v === "OWN" ? "Our own shop" : "Partner shop") },
};

const words = (s: string) => s.toLowerCase().replace(/_/g, " ");
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What an audit row changed: only fields it holds both an old and a new value for. */
export function auditChanges(row: Pick<AuditRow, "oldData" | "newData">): Change[] {
  const [from, to] = [dataOf(row.oldData), dataOf(row.newData)];
  return Object.entries(FIELDS)
    .filter(([k]) => k in from && k in to && String(from[k]) !== String(to[k]))
    .map(([k, f]) => {
      const show = (v: unknown) => (v === null || v === undefined || v === "" ? null : f.show ? f.show(v) : String(v));
      return { label: f.label, from: show(from[k]), to: show(to[k]) };
    });
}

/** What an audit row says happened, in words. Never repeats bank or UPI details from its data. */
export function describeAudit(row: AuditRow, about?: string) {
  const data = dataOf(row.newData);
  const old = dataOf(row.oldData);
  const status = text(data.status) ?? text(data.listingStatus);
  const because = text(data.reason) ?? text(data.note);
  const why = because ? `: ${because}` : "";
  const on = about ? ` ${about}` : "";
  const role = (v: unknown) => sentence(words(text(v) ?? "a role").replace(/^outlet /, "shop "));
  switch (row.action) {
    case "DELIVERY_ACCEPTED":
      return `accepted the delivery${on}`;
    case "DELIVERY_REJECTED":
      return `turned down the delivery${on}${why}`;
    case "DELIVERY_STATUS":
      return status === "DELIVERED"
        ? `delivered${on}${data.by === "otp" ? ", verified by OTP" : data.by === "photo" ? ", with photo proof" : ""}`
        : `moved the delivery${on} to ${(DELIVERY_STATUS_LABELS[status ?? ""] ?? words(status ?? "a new step")).toLowerCase()}`;
    case "DELIVERY_RIDER":
      return `assigned a delivery person to the delivery${on}`;
    case "DELIVERY_FAILED":
      return `marked the delivery${on} failed${why}`;
    case "DELIVERY_RETURNED":
      return `took the failed delivery${on} back`;
    case "DELIVERY_REASSIGNED":
      return `moved the delivery${on} to another outlet`;
    case "DELIVERY_CANCELLED":
      return `cancelled the delivery${on}${why}`;
    case "COD_DEPOSIT_CONFIRMED":
      return `confirmed cash on delivery was handed in${on}`;
    case "WITHDRAWAL_REQUESTED":
      return `asked to withdraw ${money(data.amount)}${on}`;
    case "WITHDRAWAL_APPROVED":
      return `approved the ${money(data.amount)} withdrawal${on}`;
    case "WITHDRAWAL_PAID":
      return `paid the ${money(data.amount)} withdrawal${on} by ${(WITHDRAWAL_METHODS[data.method as keyof typeof WITHDRAWAL_METHODS] ?? "hand").toLowerCase()}, ref ${data.reference ?? "none"}`;
    case "WITHDRAWAL_REJECTED":
      return `declined the ${money(data.amount)} withdrawal${on}${why}`;
    case "WITHDRAWAL_CANCELLED":
      return `cancelled the withdrawal request${on}`;
    case "LEDGER_ADJUSTED":
      return `${Number(data.amount) < 0 ? "took" : "added"} ${money(data.amount)} ${Number(data.amount) < 0 ? "off" : "to"} the balance${on}${why}`;
    case "OUTLET_PAUSED":
      return `stopped taking orders${on}${why}`;
    case "OUTLET_RESUMED":
      return `started taking orders again${on}`;
    case "SEEDED":
      return "set up the starting data";
  }
  const created = row.action === "CREATED";
  switch (row.resource) {
    case "product":
      if (row.action === "STATUS_CHANGED") {
        return `${{ PUBLISHED: "published", REJECTED: "sent back", ARCHIVED: "archived", DRAFT: "took off the shop" }[status ?? ""] ?? "changed the status of"} the product${on}${why}`;
      }
      return `${created ? "added" : row.action === "DELETED" ? "deleted" : "edited"} the product${on}`;
    case "variant":
      return `${created ? "added" : "changed"} a size${text(data.name) ? `, ${data.name},` : ""}${on}`;
    case "variant_price":
      return `changed the price${on}`;
    case "product_commission":
      return `changed the commission${on}`;
    case "product_charges":
      return `changed the partner charges${on}`;
    case "listing":
      if (row.action === "STATUS_CHANGED") return `${status === "APPROVED" ? "approved" : "declined"} the supply price${on}${why}`;
      return `${created ? "asked to supply" : "changed the supply price"}${on}`;
    case "inventory":
      return `changed the stock${on}${why}`;
    case "outlet_stock":
      return data.via === "csv" ? `uploaded stock counts for ${data.lines} lines${on}` : `confirmed ${data.confirmedLines ?? "the"} stock counts${on}`;
    case "outlet_delivery_fee":
      return `changed the delivery fee${on}`;
    case "outlet_cod":
      return `turned cash on delivery ${data.codEnabled ? "on" : "off"}${on}`;
    case "outlet_product_cod":
      return `turned cash on delivery ${data.codEnabled ? "on" : "off"} for one size${on}`;
    case "outlet_auto_accept":
      return `turned auto-accept ${data.autoAccept ? "on" : "off"}${on}`;
    case "outlet_invite":
      return `invited someone to the team as ${role(data.role)}${on}`;
    case "membership":
      if (row.action === "DELETED") return `removed the ${role(old.role)} role${on}`;
      return data.via === "invite" ? `joined the team${on}` : `gave the ${role(data.role)} role${on}`;
    case "counter_sale":
      return data.voided ? `voided a counter sale${on}${why}` : `recorded a counter sale of ${money(data.total)}${on}`;
    case "change_request":
      return `${row.action === "APPROVED" ? "approved" : "declined"} ${
        { SERVICE_AREA: "a delivery area", OUTLET_PRODUCT_EDIT: "a product edit", COMMISSION: "a commission change" }[String(data.kind)] ?? "a request"
      }${on}${why}`;
    case "outlet":
      if (row.action === "STATUS_CHANGED") return `${{ ACTIVE: "approved", REJECTED: "declined", SUSPENDED: "suspended" }[status ?? ""] ?? "changed the status of"} the shop${on}${why}`;
      if (created) return data.via === "application" ? `applied to sell${on}` : `added the shop${on}`;
      return `changed the shop's details${on}`;
    case "commerce_rule": {
      const act = words(row.action).replace(/^(outlet|shop) coupon /, "").replace(/ by admin$/, "");
      return `${act} ${/COUPON/.test(row.action) || data.outletId ? "a shop coupon" : "a pricing rule"}${on}${why}`;
    }
    case "review":
      return `${row.action === "APPROVED" ? "approved" : "hid"} a review${on}`;
    case "order":
      return `changed the order status${on}${status ? ` to ${words(status)}` : ""}`;
  }
  if (row.action === "STATUS_CHANGED") return `changed the ${words(row.resource)} status${on}${status ? ` to ${words(status)}` : ""}`;
  const verb = { CREATED: "added", UPDATED: "changed", DELETED: "deleted" }[row.action] ?? words(row.action);
  return `${verb} the ${words(row.resource)}${on}${why}`;
}

/** Which filter chip an audit row falls under. */
export function auditKind(row: Pick<AuditRow, "action" | "resource" | "newData">): ActivityKind {
  if (/^(WITHDRAWAL_|LEDGER_)/.test(row.action)) return "money";
  if (row.action === "COD_DEPOSIT_CONFIRMED") return "cash";
  if (row.action === "DELIVERY_FAILED") return "failed";
  if (row.action === "DELIVERY_CANCELLED" || row.action === "DELIVERY_REJECTED") return "closed";
  if (row.resource === "delivery") return dataOf(row.newData).status === "DELIVERED" ? "delivered" : "delivery";
  if (row.resource === "order") return "status";
  if (/^(variant_price|product_commission|product_charges)$/.test(row.resource)) return "price";
  if (/^(inventory|outlet_stock|counter_sale)$/.test(row.resource)) return "stock";
  if (/^(membership|outlet_invite)$/.test(row.resource)) return "people";
  if (row.resource === "change_request" || ((row.resource === "listing" || row.resource === "product" || row.resource === "outlet") && row.action === "STATUS_CHANGED")) return "approval";
  if (row.resource === "review") return "review";
  return "audit";
}

type DeliveryRow = {
  id: string;
  status: string;
  mode: string;
  createdAt: Date;
  updatedAt: Date;
  acceptedAt: Date | null;
  deliveredAt: Date | null;
  closeReason: string | null;
  proofPhoto: string | null;
  outlet: { name: string } | null;
};

/**
 * A delivery's steps: what the audit log recorded (with who did it), plus
 * what only the delivery's own timestamps know — when it was created, and
 * an acceptance, drop or close nobody audited (an offer that lapsed, say).
 */
export function deliveryActivity<D extends DeliveryRow>({
  deliveries,
  audits,
  name,
  label,
  href,
  context,
}: {
  deliveries: D[];
  /** Audit rows for these deliveries, and any others to show alongside. */
  audits: AuditRow[];
  name: (key: string | null | undefined) => string;
  /** How a delivery is named in a sentence: "PN-1042", "PN-1042 from Green Leaf". */
  label: (d: D) => string;
  href?: (d: D) => string;
  /** What a non-delivery audit row is about ("Money plant listing"), by resourceId. */
  context?: Map<string, string>;
}): Activity[] {
  const byId = new Map(deliveries.map((d) => [d.id, d]));
  const seen = new Set(
    audits.map((a) => `${a.resourceId}:${a.action === "DELIVERY_STATUS" ? (a.newData as { status?: string } | null)?.status : a.action}`)
  );
  const out: Activity[] = [];
  for (const d of deliveries) {
    const outlet = d.outlet?.name ?? "No outlet";
    const link = href?.(d);
    out.push({
      id: `dc-${d.id}`,
      at: d.createdAt,
      kind: "delivery",
      who: outlet,
      what: d.mode === "PICKUP" ? `sold ${label(d)} in the shop, paid online` : `was offered ${label(d)} (${d.mode === "COURIER" ? "courier" : "local"})`,
      href: link,
    });
    if (d.acceptedAt && !seen.has(`${d.id}:DELIVERY_ACCEPTED`))
      out.push({ id: `da-${d.id}`, at: d.acceptedAt, kind: "delivery", who: outlet, what: `accepted ${label(d)}`, href: link });
    if (d.deliveredAt && !seen.has(`${d.id}:DELIVERED`))
      out.push({
        id: `dd-${d.id}`,
        at: d.deliveredAt,
        kind: "delivered",
        who: outlet,
        what: `${d.mode === "PICKUP" ? "handed over" : "delivered"} ${label(d)}${d.mode === "LOCAL" ? (d.proofPhoto ? ", with photo proof" : ", verified by OTP") : ""}`,
        href: link,
      });
    const closedBy = ["DELIVERY_REJECTED", "DELIVERY_CANCELLED", "DELIVERY_REASSIGNED", "DELIVERY_RETURNED"];
    if ((d.status === "REJECTED" || d.status === "CANCELLED") && !closedBy.some((a) => seen.has(`${d.id}:${a}`)))
      out.push({
        id: `dx-${d.id}`,
        at: d.updatedAt,
        kind: "closed",
        who: outlet,
        what: `${d.status === "REJECTED" ? "passed on" : "had cancelled"} ${label(d)}${d.closeReason ? `: ${d.closeReason}` : ""}`,
        href: link,
      });
  }
  for (const a of audits) {
    const d = byId.get(a.resourceId);
    out.push({
      id: `au-${a.id}`,
      at: a.createdAt,
      kind: auditKind(a),
      changes: auditChanges(a),
      who: name(a.actor),
      what: describeAudit(a, d ? `for ${label(d)}` : context?.get(a.resourceId)),
      href: d ? href?.(d) : undefined,
    });
  }
  return out;
}

/** Stock moves a person made. Sales and returns to the shelf show as their orders instead. */
const BY_HAND: string[] = [M.COUNT, M.ADJUST, M.CSV_IMPORT, M.NEW_LINE];
const STOCK_WORDS: Record<string, string> = {
  COUNT: "counted",
  ADJUST: "corrected the stock of",
  CSV_IMPORT: "uploaded a count for",
  NEW_LINE: "added opening stock for",
};
const plusMinus = (n: number) => `${n < 0 ? "−" : "+"}${Math.abs(n)}`;

/**
 * Names for a timeline. A shop reading its own sees its team by name and
 * everyone else as "Peace Nursery": staff names aren't theirs to have.
 */
async function namesFor(keys: Array<string | null | undefined>, shopTeam?: string) {
  const name = await actorNames(keys);
  if (!shopTeam) return name;
  const team = await prisma.membership.findMany({ where: { outletId: shopTeam }, select: { user: { select: { id: true, email: true } } } });
  const own = new Set(team.flatMap((m) => [m.user.id, m.user.email]).filter(Boolean));
  return (key: string | null | undefined) => (!key || key === "system" ? "System" : own.has(key) ? name(key) : "Peace Nursery");
}

const PRICE_FIELDS: Record<string, string> = { PRICE: "Price", COMPARE_PRICE: "Old price", SHOP_PRICE: "Shop price", SELL_CHANNEL: "Where it's sold", COMMISSION: "Commission", CHARGES: "Charges" };

function priceRow(c: Awaited<ReturnType<typeof productHistory>>[number], who: string, of?: string, href?: string): Activity {
  const show = (v: string | null) => (v !== null && /PRICE/.test(c.field) ? money(Number(v)) : v !== null && c.field === "SELL_CHANNEL" ? (SELL_CHANNEL_LABELS[v] ?? v) : v);
  const label = PRICE_FIELDS[c.field] ?? c.field;
  return {
    id: `pc-${c.id}`,
    at: c.createdAt,
    kind: "price",
    who,
    what: `changed the ${label.toLowerCase()}${[of, c.variantName].filter(Boolean).length ? ` of ${[of, c.variantName].filter(Boolean).join(", ")}` : ""}${c.note ? ` (${c.note})` : ""}`,
    href,
    changes: [{ label, from: show(c.fromValue), to: show(c.toValue) }],
  };
}

/**
 * Everything that happened to one product: prices, stock counts, approvals,
 * edits, sales and reviews. With `shop`, only what that shop may see.
 */
export async function productActivity(productId: string, opts: { shop?: string; orderHref?: (orderId: string) => string } = {}): Promise<Activity[]> {
  const at = opts.shop ? { outletId: opts.shop } : {};
  const inventory = await prisma.inventory.findMany({ where: { ...at, variant: { productId } }, select: { id: true, outlet: { select: { name: true } } } });
  const requests = await prisma.changeRequest.findMany({ where: { targetId: productId, ...at }, orderBy: { createdAt: "desc" }, take: 30 });
  const [audits, prices, moves, sold, reviews] = await Promise.all([
    auditFor([productId, ...inventory.map((i) => i.id)], 100),
    productHistory(productId),
    prisma.stockMovement.findMany({
      where: { ...at, variant: { productId }, kind: { in: BY_HAND } },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { variant: { select: { name: true } }, outlet: { select: { name: true } } },
    }),
    prisma.orderItem.findMany({
      where: { ...at, variant: { productId }, order: { status: { not: "PENDING" } } },
      orderBy: { order: { createdAt: "desc" } },
      take: 100,
      select: {
        id: true,
        quantity: true,
        total: true,
        cancelledAt: true,
        variant: { select: { name: true } },
        order: { select: { id: true, orderNumber: true, createdAt: true } },
      },
    }),
    prisma.review.findMany({ where: { productId }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, rating: true, createdAt: true, user: { select: { name: true } } } }),
  ]);
  // Stock corrections and price changes come from their own histories, with sizes and amounts.
  const kept = audits.filter((a) => !["inventory", "product_commission", "product_charges", "variant_price"].includes(a.resource));
  const name = await namesFor(
    [...kept.map((a) => a.actor), ...prices.map((p) => p.changedBy), ...moves.map((m) => m.userId), ...requests.flatMap((r) => [r.requestedBy, r.reviewedBy])],
    opts.shop
  );
  const at_ = new Map(inventory.map((i) => [i.id, `at ${i.outlet.name}`]));
  return [
    ...kept.map((a) => ({ id: `au-${a.id}`, at: a.createdAt, kind: auditKind(a), who: name(a.actor), what: describeAudit(a, opts.shop ? undefined : at_.get(a.resourceId)), changes: auditChanges(a) })),
    ...prices.filter((p) => p.field !== "STATUS").map((p) => priceRow(p, name(p.changedBy))),
    ...moves.map((m) => ({
      id: `sm-${m.id}`,
      at: m.createdAt,
      kind: "stock" as const,
      who: name(m.userId),
      what: `${STOCK_WORDS[m.kind]} ${m.variant.name}${opts.shop ? "" : ` at ${m.outlet.name}`}: ${plusMinus(m.change)}${m.note ? ` (${m.note})` : ""}`,
    })),
    ...sold.map((i) => ({
      id: `oi-${i.id}`,
      at: i.order.createdAt,
      kind: "order" as const,
      who: `Order ${i.order.orderNumber}`,
      what: `${i.cancelledAt ? "had" : "bought"} ${i.quantity} × ${i.variant.name}, ${money(Number(i.total))}${i.cancelledAt ? ", then cancelled" : ""}`,
      href: opts.orderHref?.(i.order.id),
    })),
    ...requestRows(requests, name),
    ...reviews.map((r) => ({ id: `rv-${r.id}`, at: r.createdAt, kind: "review" as const, who: r.user.name ?? "A customer", what: `gave it ${r.rating} out of 5` })),
  ];
}

function requestRows(
  requests: Array<{ id: string; kind: string; status: string; createdAt: Date; requestedBy: string; reviewedBy: string | null; reviewedAt: Date | null; reviewNote: string | null }>,
  name: (key: string | null | undefined) => string,
  href?: string
): Activity[] {
  return requests.flatMap((c) => {
    const what = { SERVICE_AREA: "a delivery area change", COMMISSION: "a commission change" }[c.kind] ?? "a product edit";
    return [
      { id: `cr-${c.id}`, at: c.createdAt, kind: "approval" as const, who: name(c.requestedBy), what: `asked for ${what}`, href },
      ...(c.reviewedAt
        ? [
            {
              id: `cv-${c.id}`,
              at: c.reviewedAt,
              kind: "approval" as const,
              who: name(c.reviewedBy),
              what: `${c.status === "APPROVED" ? "approved" : "declined"} ${what}${c.reviewNote ? `: ${c.reviewNote}` : ""}`,
              href,
            },
          ]
        : []),
    ];
  });
}

/**
 * Everything one shop did and everything done to it. The admin page and the
 * shop's own Activity page read the same list; `forShop` hides staff names
 * and links into the admin.
 */
export async function shopActivity(
  outlet: { id: string; name: string; type: string; createdAt: Date },
  opts: { money: boolean; forShop?: boolean; orderHref?: (orderId: string, deliveryId: string | null) => string | undefined }
): Promise<Activity[]> {
  const at = { outletId: outlet.id };
  const [deliveries, products, listings, ledger, withdrawals, requests, moves, sales] = await Promise.all([
    prisma.delivery.findMany({
      where: { ...at, status: { not: "AWAITING_PAYMENT" } },
      orderBy: { createdAt: "desc" },
      take: 60,
      include: { order: { select: { id: true, orderNumber: true } }, outlet: { select: { name: true } } },
    }),
    prisma.product.findMany({ where: { ownerOutletId: outlet.id }, orderBy: { updatedAt: "desc" }, take: 100, select: { id: true, name: true } }),
    prisma.inventory.findMany({
      where: at,
      orderBy: { updatedAt: "desc" },
      take: 200,
      select: { id: true, variant: { select: { name: true, product: { select: { name: true } } } } },
    }),
    opts.money
      ? prisma.outletLedgerEntry.findMany({
          where: { ...at, kind: { not: L.WITHDRAWAL } },
          orderBy: { createdAt: "desc" },
          take: 300,
          include: { delivery: { select: { order: { select: { id: true, orderNumber: true } } } } },
        })
      : [],
    opts.money ? prisma.withdrawalRequest.findMany({ where: at, orderBy: { createdAt: "desc" }, take: 40 }) : [],
    prisma.changeRequest.findMany({ where: at, orderBy: { createdAt: "desc" }, take: 40 }),
    prisma.stockMovement.findMany({
      where: { ...at, kind: { in: BY_HAND } },
      orderBy: { createdAt: "desc" },
      take: 60,
      include: { variant: { select: { name: true, product: { select: { name: true } } } } },
    }),
    prisma.counterSale.findMany({ where: at, orderBy: { createdAt: "desc" }, take: 40 }),
  ]);
  const productName = new Map(products.map((p) => [p.id, p.name]));
  const [auditRows, prices] = await Promise.all([
    auditFor([outlet.id, ...deliveries.map((d) => d.id), ...products.map((p) => p.id), ...listings.map((l) => l.id)], 200),
    prisma.productChange.findMany({ where: { productId: { in: products.map((p) => p.id) }, field: { not: "STATUS" } }, orderBy: { createdAt: "desc" }, take: 60 }),
  ]);
  // Money, stock, prices and counter sales come from their own tables, with
  // amounts and reasons; their audit rows would only repeat them.
  const audits = auditRows.filter(
    (a) => !/^(WITHDRAWAL_|LEDGER_)/.test(a.action) && !["inventory", "product_commission", "product_charges"].includes(a.resource)
  );
  const name = await namesFor(
    [
      ...audits.map((a) => a.actor),
      ...ledger.map((e) => e.createdBy),
      ...withdrawals.flatMap((w) => [w.requestedBy, w.approvedBy, w.decidedBy]),
      ...requests.flatMap((c) => [c.requestedBy, c.reviewedBy]),
      ...moves.map((m) => m.userId),
      ...sales.flatMap((s) => [s.recordedBy, s.voidedBy]),
      ...prices.map((p) => p.changedBy),
    ],
    opts.forShop ? outlet.id : undefined
  );
  const context = new Map<string, string>([
    ...products.map((p) => [p.id, p.name] as const),
    ...listings.map((l) => [l.id, `for ${l.variant.product.name}, ${l.variant.name}`] as const),
  ]);
  const orderLink = (orderId: string, deliveryId: string | null) => opts.orderHref?.(orderId, deliveryId);

  // One wallet row per delivered order (its lines summed); the rest as they are.
  const groups = new Map<string, typeof ledger>();
  for (const e of ledger) {
    const key = e.deliveryId && e.kind !== L.ADJUSTMENT && e.kind !== L.RECOVERY ? e.deliveryId : e.id;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const financeHref = opts.forShop ? undefined : "/admin/finance";
  const amount = (paise: number) => formatINR(Math.abs(paise));
  return [
    { id: "created", at: outlet.createdAt, kind: "approval", who: outlet.name, what: outlet.type === "OWN" ? "was added" : "applied to sell on Peace Nursery" },
    ...deliveryActivity({ deliveries, audits, name, label: (d) => d.order.orderNumber, href: (d) => orderLink(d.order.id, d.id) ?? "", context }).map((a) =>
      a.href ? a : { ...a, href: undefined }
    ),
    ...[...groups.values()].map((entries): Activity => {
      const first = entries[entries.length - 1];
      const net = entries.reduce((s, e) => s + e.amount, 0);
      const order = first.delivery?.order;
      const moved = `${amount(net)} ${net < 0 ? "off" : "to"} the balance`;
      return first.kind === L.ADJUSTMENT || first.kind === L.RECOVERY
        ? { id: `l-${first.id}`, at: first.createdAt, kind: "money", who: name(first.createdBy), what: `${net < 0 ? "took" : "added"} ${moved}${first.note ? `: ${first.note}` : ""}` }
        : {
            id: `l-${first.id}`,
            at: first.createdAt,
            kind: "money",
            who: order ? `Order ${order.orderNumber}` : "Wallet",
            what: order ? `${net < 0 ? "took" : "added"} ${moved}` : `${moved}, ${(LEDGER_KIND_LABELS[first.kind] ?? words(first.kind)).replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}`,
            href: order ? orderLink(order.id, first.deliveryId) : undefined,
          };
    }),
    ...withdrawals.flatMap((w): Activity[] => [
      { id: `w-${w.id}`, at: w.createdAt, kind: "money", who: name(w.requestedBy), what: `asked to withdraw ${amount(w.amount)}`, href: financeHref },
      ...(w.approvedAt
        ? [{ id: `wa-${w.id}`, at: w.approvedAt, kind: "money" as const, who: name(w.approvedBy), what: `approved the ${amount(w.amount)} withdrawal`, href: financeHref }]
        : []),
      ...(w.decidedAt
        ? [
            {
              id: `wd-${w.id}`,
              at: w.decidedAt,
              kind: "money" as const,
              who: name(w.decidedBy),
              what: `${w.status === "PAID" ? "paid" : w.status === "REJECTED" ? "declined" : "cancelled"} the ${amount(w.amount)} withdrawal${w.reference ? `, ref ${w.reference}` : ""}${w.adminNote ? `: ${w.adminNote}` : ""}`,
              href: financeHref,
            },
          ]
        : []),
    ]),
    ...requestRows(requests, name, opts.forShop ? undefined : "/admin/approvals"),
    ...moves.map((m): Activity => ({
      id: `sm-${m.id}`,
      at: m.createdAt,
      kind: "stock",
      who: name(m.userId),
      what: `${STOCK_WORDS[m.kind]} ${m.variant.product.name}, ${m.variant.name}: ${plusMinus(m.change)}${m.note ? ` (${m.note})` : ""}`,
    })),
    ...sales.flatMap((s): Activity[] => [
      { id: `cs-${s.id}`, at: s.createdAt, kind: "order", who: name(s.recordedBy), what: `sold ${money(Number(s.total))} at the counter, CS-${s.number}` },
      ...(s.voidedAt ? [{ id: `cv-${s.id}`, at: s.voidedAt, kind: "closed" as const, who: name(s.voidedBy), what: `voided counter sale CS-${s.number}${s.voidReason ? `: ${s.voidReason}` : ""}` }] : []),
    ]),
    ...prices.map((p) => priceRow({ ...p, by: "", variantName: null }, name(p.changedBy), productName.get(p.productId))),
  ];
}

/** What each audit row is about, as a name to show and a page to open. */
export async function auditRecords(rows: AuditRow[]): Promise<Map<string, { label: string; href?: string }>> {
  const ids = (...resources: string[]) => [...new Set(rows.filter((r) => resources.includes(r.resource)).map((r) => r.resourceId))];
  const [products, variants, outlets, orders, deliveries, stock, categories, rules, sales, requests] = await Promise.all([
    prisma.product.findMany({ where: { id: { in: ids("product", "variant_price", "product_commission", "product_charges") } }, select: { id: true, name: true } }),
    prisma.productVariant.findMany({ where: { id: { in: ids("variant", "variant_price") } }, select: { id: true, name: true, product: { select: { id: true, name: true } } } }),
    // Outlet settings and memberships are all logged against the outlet.
    prisma.outlet.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.resourceId))] } }, select: { id: true, name: true } }),
    prisma.order.findMany({ where: { id: { in: ids("order") } }, select: { id: true, orderNumber: true } }),
    prisma.delivery.findMany({ where: { id: { in: ids("delivery") } }, select: { id: true, order: { select: { id: true, orderNumber: true } } } }),
    prisma.inventory.findMany({
      where: { id: { in: ids("inventory", "listing") } },
      select: { id: true, outlet: { select: { name: true } }, variant: { select: { name: true, product: { select: { id: true, name: true } } } } },
    }),
    prisma.category.findMany({ where: { id: { in: ids("category") } }, select: { id: true, name: true } }),
    prisma.commerceRule.findMany({ where: { id: { in: ids("commerce_rule") } }, select: { id: true, name: true, couponCode: { select: { code: true } } } }),
    prisma.counterSale.findMany({ where: { id: { in: ids("counter_sale") } }, select: { id: true, number: true, outlet: { select: { id: true, name: true } } } }),
    prisma.changeRequest.findMany({ where: { id: { in: ids("change_request") } }, select: { id: true, outlet: { select: { id: true, name: true } } } }),
  ]);
  return new Map<string, { label: string; href?: string }>([
    ...products.map((p) => [p.id, { label: p.name, href: `/admin/products/${p.id}` }] as const),
    ...variants.map((v) => [v.id, { label: `${v.product.name}, ${v.name}`, href: `/admin/products/${v.product.id}` }] as const),
    ...outlets.map((o) => [o.id, { label: o.name, href: `/admin/outlets/${o.id}` }] as const),
    ...orders.map((o) => [o.id, { label: o.orderNumber, href: `/admin/orders/${o.id}` }] as const),
    ...deliveries.map((d) => [d.id, { label: d.order.orderNumber, href: `/admin/orders/${d.order.id}` }] as const),
    ...stock.map((i) => [i.id, { label: `${i.variant.product.name}, ${i.variant.name}, at ${i.outlet.name}`, href: `/admin/products/${i.variant.product.id}` }] as const),
    ...categories.map((c) => [c.id, { label: c.name, href: "/admin/categories" }] as const),
    ...rules.map((r) => [r.id, { label: r.couponCode?.code ?? r.name, href: `/admin/rules/${r.id}` }] as const),
    ...sales.map((s) => [s.id, { label: `CS-${s.number}, ${s.outlet.name}`, href: `/admin/outlets/${s.outlet.id}?tab=activity` }] as const),
    ...requests.map((r) => [r.id, { label: r.outlet.name, href: `/admin/outlets/${r.outlet.id}` }] as const),
  ]);
}
