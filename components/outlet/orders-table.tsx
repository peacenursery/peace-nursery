import type { ReactNode } from "react";
import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { OutletDeliveryRow } from "@/components/outlet/delivery-row";
import { deliveryWay } from "@/lib/constants";

const stamp = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Delivered orders, one dense row each. Open ones are cards (orders-board.tsx): they have a next step. */
export function DeliveredTable({
  deliveries,
  slug,
  riders,
  heads,
}: {
  deliveries: Array<OutletDeliveryRow & { deliveredAt: Date | null }>;
  slug: string;
  riders: Array<{ id: string; label: string }>;
  /** Sortable headers from the page. */
  heads: { order: ReactNode; due: ReactNode };
}) {
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            {heads.order}
            <TableHead>Customer</TableHead>
            <TableHead>Items</TableHead>
            {heads.due}
            <TableHead>Delivery person</TableHead>
            <TableHead className="text-right">Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {deliveries.map((d) => {
            const summary = d.items.map((i) => `${i.quantity} × ${i.name}`).join(", ");
            return (
              <TableRow key={d.id}>
                <TableCell className="pl-5">
                  <Link href={`/outlet/${slug}/orders/${d.id}`} className="font-semibold underline-offset-2 hover:underline">
                    {d.order.orderNumber}
                  </Link>
                  <p className="text-xs text-muted-foreground">{deliveryWay(d.mode)}</p>
                </TableCell>
                <TableCell className="max-w-40 truncate">{d.order.address?.name ?? d.order.user.name ?? "No name given"}</TableCell>
                <TableCell className="max-w-64">
                  <p className="truncate" title={summary}>
                    {summary}
                  </p>
                </TableCell>
                <TableCell className="text-muted-foreground tabular-nums">{stamp.format(d.deliveredAt ?? d.createdAt)}</TableCell>
                <TableCell>{d.mode === "COURIER" ? (d.trackingNumber ? `AWB ${d.trackingNumber}` : "Courier") : (riders.find((r) => r.id === d.riderId)?.label ?? "—")}</TableCell>
                <TableCell className="pr-5 text-right font-semibold tabular-nums">₹{d.items.reduce((n, i) => n + Number(i.total), 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
