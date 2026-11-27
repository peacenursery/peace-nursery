import "server-only";
import { prisma } from "@/lib/prisma";
import { DELIVERY_STATUS_LABELS } from "@/lib/constants";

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
  | "audit";

export type Activity = {
  id: string;
  at: Date;
  kind: ActivityKind;
  who: string;
  what: string;
  href?: string;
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
    select: { id: true, actor: true, action: true, resource: true, resourceId: true, newData: true, createdAt: true },
  });
}

type AuditRow = Awaited<ReturnType<typeof auditFor>>[number];

const words = (s: string) => s.toLowerCase().replace(/_/g, " ");

/** What an audit row says happened. Reads only `status` and `reason` from its data. */
export function describeAudit(row: AuditRow, about?: string) {
  const data = (row.newData && typeof row.newData === "object" && !Array.isArray(row.newData) ? row.newData : {}) as Record<
    string,
    unknown
  >;
  const status = typeof data.status === "string" ? data.status : null;
  const reason = typeof data.reason === "string" ? data.reason : null;
  const on = about ? ` ${about}` : "";
  switch (row.action) {
    case "DELIVERY_ACCEPTED":
      return `accepted the delivery${on}`;
    case "DELIVERY_REJECTED":
      return `turned down the delivery${on}${reason ? `: ${reason}` : ""}`;
    case "DELIVERY_STATUS":
      return status === "DELIVERED"
        ? `delivered${on}${data.by === "otp" ? ", verified by OTP" : data.by === "photo" ? ", with photo proof" : ""}`
        : `moved the delivery${on} to ${(DELIVERY_STATUS_LABELS[status ?? ""] ?? words(status ?? "a new step")).toLowerCase()}`;
    case "DELIVERY_RIDER":
      return `assigned a delivery person to the delivery${on}`;
    case "DELIVERY_FAILED":
      return `marked the delivery${on} failed${reason ? `: ${reason}` : ""}`;
    case "DELIVERY_RETURNED":
      return `took the failed delivery${on} back`;
    case "DELIVERY_REASSIGNED":
      return `moved the delivery${on} to another outlet`;
    case "DELIVERY_CANCELLED":
      return `cancelled the delivery${on}${reason ? `: ${reason}` : ""}`;
    case "COD_DEPOSIT_CONFIRMED":
      return `confirmed cash on delivery was handed in${on}`;
    case "STATUS_CHANGED":
      return `changed the ${words(row.resource)} status${on}${status ? ` to ${words(status)}` : ""}`;
    default:
      return `${words(row.action)} ${words(row.resource)}${on}${reason ? `: ${reason}` : ""}`;
  }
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
      what: `was offered ${label(d)} (${d.mode === "COURIER" ? "courier" : "local"})`,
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
        what: `delivered ${label(d)}${d.mode === "LOCAL" ? (d.proofPhoto ? ", with photo proof" : ", verified by OTP") : ""}`,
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
      kind:
        a.action === "DELIVERY_FAILED"
          ? "failed"
          : a.action === "DELIVERY_CANCELLED" || a.action === "DELIVERY_REJECTED"
            ? "closed"
            : (a.newData as { status?: string } | null)?.status === "DELIVERED"
              ? "delivered"
              : a.action === "COD_DEPOSIT_CONFIRMED"
                ? "cash"
                : a.resource === "delivery"
                  ? "delivery"
                  : "audit",
      who: name(a.actor),
      what: describeAudit(a, d ? `for ${label(d)}` : context?.get(a.resourceId)),
      href: d ? href?.(d) : undefined,
    });
  }
  return out;
}
