import Link from "next/link";
import { AlertTriangle, CheckCircle2, ClipboardCheck, LifeBuoy, RotateCcw, Truck, Wallet, type LucideIcon } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/auth-guard";
import { adminQueues } from "@/lib/ops-metrics";
import { reassignOptions } from "@/lib/coverage";
import { Panel } from "@/components/admin/page-header";
import { DeliveryOverride } from "@/components/admin/delivery-override";
import { cn } from "@/lib/utils";
import { EntityPeek } from "@/components/shared/entity-peek";

const plural = (n: number, word: string) => (n ? `${n} ${word}${n === 1 ? "" : "s"}` : null);

type Queue = { key: string; label: string; detail: string; action: string; count: number; href: string; icon: LucideIcon; urgent?: boolean };

const hold = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", day: "numeric", month: "short" });

/** Everything waiting on this person, with only the queues their role may open. */
export async function needsYou(): Promise<Queue[]> {
  const [q, canOrders, canApprove, canFinance, canSupport] = await Promise.all([
    adminQueues(),
    can("order", "read"),
    can("product", "publish"),
    can("finance", "read"),
    can("support", "read"),
  ]);
  return [
    canOrders && { key: "hold", label: `${plural(q.onHold, "order")} no shop could take`, detail: "Give it to a shop before it's cancelled and refunded", action: "See all", urgent: true, count: q.onHold, href: "/admin/deliveries", icon: Truck },
    canOrders && { key: "returns", label: `${plural(q.returns, "complaint")} to decide`, detail: "See the photos, then refund, replace or say no", action: "See photos", count: q.returns, href: "/admin/returns?status=PENDING", icon: RotateCcw },
    canOrders && { key: "refunds", label: `${plural(q.refundsFailed, "refund")} didn't go through`, detail: "Pay it back by hand", action: "Pay back", urgent: true, count: q.refundsFailed, href: "/admin/deliveries", icon: AlertTriangle },
    canApprove && { key: "approvals", label: `${plural(q.approvals, "thing")} from shops to check`, action: "Check them", detail: [plural(q.applications, "application"), plural(q.products, "product"), plural(q.listings, "listing"), plural(q.requests, "request"), plural(q.shopCoupons, "coupon")].filter(Boolean).join(" · ") || "Shop submissions", count: q.approvals, href: "/admin/approvals", icon: ClipboardCheck },
    canSupport && { key: "tickets", label: `${plural(q.tickets, "customer")} waiting for a reply`, detail: "Take it, or hand it to someone", action: "Reply", count: q.tickets, href: "/admin/support?who=unassigned", icon: LifeBuoy },
    canFinance && { key: "withdrawals", label: `${plural(q.withdrawals, "shop")} asked for money`, detail: "Check it, then pay and record it", action: "Check and pay", count: q.withdrawals, href: "/admin/finance", icon: Wallet },
  ].filter((x): x is Queue => !!x && x.count > 0);
}

/**
 * Home's first panel: every queue with something waiting, biggest risk
 * first, each with the button that finishes it.
 * Deliveries nobody could take are the one thing with a clock on it, so
 * they can be given to an outlet (or cancelled) right here.
 */
export async function NeedsYou({ queues }: { queues: Queue[] }) {
  const [canReassign, canCancel] = await Promise.all([can("order", "reassign"), can("order", "cancel")]);
  const held =
    queues.some((x) => x.key === "hold")
      ? await prisma.delivery.findMany({
          where: { status: "ON_HOLD" },
          orderBy: { holdExpiresAt: "asc" },
          take: 3,
          select: {
            id: true,
            outletId: true,
            holdExpiresAt: true,
            items: { where: { cancelledAt: null }, select: { kind: true, name: true, quantity: true } },
            order: { select: { id: true, orderNumber: true, address: { select: { pincode: true, latitude: true, longitude: true } } } },
          },
        })
      : [];
  const options = canReassign ? await reassignOptions(held) : new Map<string, Array<{ id: string; label: string }>>();

  if (queues.length === 0) {
    return (
      <Panel>
        <p className="flex items-center gap-2 text-sm">
          <CheckCircle2 className="size-5 text-pn-success-ink" aria-hidden />
          New orders are going to shops on their own.
        </p>
      </Panel>
    );
  }

  return (
    <Panel bodyClassName="p-0">
      <ul className="divide-y divide-pn-neutral-200">
        {queues.map((x) => (
          <li key={x.key}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
              <span className={cn("grid size-11 shrink-0 place-items-center rounded-2xl", x.urgent ? "bg-pn-danger-tint text-pn-danger-ink" : "bg-pn-gold-100 text-pn-warning-ink")}>
                <x.icon className="size-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1 basis-48">
                <span className="block font-bold">{x.label}</span>
                <span className="block text-sm text-pn-neutral-650">{x.detail}</span>
              </span>
              <Link
                href={x.href}
                aria-label={`${x.action}: ${x.label}`}
                className="inline-flex h-11 min-w-36 items-center justify-center rounded-[0.875rem] bg-primary px-4 text-sm font-bold text-primary-foreground hover:bg-pn-green-800 max-sm:w-full"
              >
                {x.action}
              </Link>
            </div>
            {x.key === "hold" && held.length > 0 && (
              <ul className="space-y-3 mx-5 mb-4 rounded-2xl bg-pn-cream px-4 py-3.5">
                {held.map((d) => (
                  <li key={d.id} className="space-y-2 text-sm">
                    <p>
                      <EntityPeek kind="order" id={d.order.id} href={`/admin/orders/${d.order.id}`} className="font-medium hover:underline">
                        {d.order.orderNumber}
                      </EntityPeek>
                      <span className="text-muted-foreground">
                        {" "}
                        · {d.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}
                        {d.holdExpiresAt ? ` · cancelled ${hold.format(d.holdExpiresAt)} if nobody takes it` : ""}
                      </span>
                    </p>
                    <DeliveryOverride
                      deliveryId={d.id}
                      outlets={d.items.some((i) => i.kind === "OUTLET") ? [] : (options.get(d.id) ?? [])}
                      canReassign={canReassign}
                      canCancel={canCancel}
                    />
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

