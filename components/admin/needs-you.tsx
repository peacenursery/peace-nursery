import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, ClipboardCheck, LifeBuoy, RotateCcw, Truck, Wallet, type LucideIcon } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/auth-guard";
import { adminQueues } from "@/lib/ops-metrics";
import { reassignOptions } from "@/lib/coverage";
import { Panel } from "@/components/admin/page-header";
import { DeliveryOverride } from "@/components/admin/delivery-override";
import { EntityPeek } from "@/components/shared/entity-peek";

const plural = (n: number, word: string) => (n ? `${n} ${word}${n === 1 ? "" : "s"}` : null);

type Queue = { key: string; label: string; detail: string; count: number; href: string; icon: LucideIcon };

const hold = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", day: "numeric", month: "short" });

/**
 * The dashboard's first panel: every queue with something waiting, biggest
 * risk first, each a click from the exact filtered list that finishes it.
 * Deliveries nobody could take are the one thing with a clock on it, so
 * they can be given to an outlet (or cancelled) right here.
 */
export async function NeedsYou() {
  const [q, canOrders, canReassign, canCancel, canApprove, canFinance, canSupport] = await Promise.all([
    adminQueues(),
    can("order", "read"),
    can("order", "reassign"),
    can("order", "cancel"),
    can("product", "publish"),
    can("finance", "read"),
    can("support", "read"),
  ]);

  const queues: Queue[] = [
    canOrders && { key: "hold", label: "Deliveries nobody could take", detail: "Give each to an outlet before it's cancelled and refunded", count: q.onHold, href: "/admin/deliveries", icon: Truck },
    canOrders && { key: "returns", label: "Complaints to decide", detail: "Refund, replace or reject, with the customer's photos", count: q.returns, href: "/admin/returns?status=PENDING", icon: RotateCcw },
    canOrders && { key: "refunds", label: "Refunds that failed", detail: "Pay these back by hand", count: q.refundsFailed, href: "/admin/deliveries", icon: AlertTriangle },
    canApprove && { key: "approvals", label: "Approvals", detail: [plural(q.applications, "application"), plural(q.products, "product"), plural(q.listings, "listing"), plural(q.requests, "request"), plural(q.shopCoupons, "coupon")].filter(Boolean).join(" · ") || "Outlet submissions", count: q.approvals, href: "/admin/approvals", icon: ClipboardCheck },
    canSupport && { key: "tickets", label: "Unassigned conversations", detail: "Take one, or hand it to someone", count: q.tickets, href: "/admin/support?who=unassigned", icon: LifeBuoy },
    canFinance && { key: "withdrawals", label: "Payouts to make", detail: "Partners waiting on their money", count: q.withdrawals, href: "/admin/finance", icon: Wallet },
  ].filter((x): x is Queue => !!x && x.count > 0);

  const held =
    canOrders && q.onHold > 0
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
          Nothing is waiting on you. New orders are going to outlets on their own.
        </p>
      </Panel>
    );
  }

  return (
    <Panel title="Needs you" description="Oldest risk first. Each opens the list that finishes it." bodyClassName="p-0">
      <ul className="divide-y">
        {queues.map((x) => (
          <li key={x.key}>
            <Link href={x.href} className="flex min-h-14 items-center gap-4 px-5 py-3 transition-colors hover:bg-pn-cream">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-pn-warning-tint text-pn-warning-ink">
                <x.icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{x.label}</span>
                <span className="block truncate text-sm text-muted-foreground">{x.detail}</span>
              </span>
              <span className="text-lg font-semibold tabular-nums">{x.count}</span>
              <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
            </Link>
            {x.key === "hold" && held.length > 0 && (
              <ul className="space-y-3 border-t border-dashed bg-pn-cream/40 px-5 py-3">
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

