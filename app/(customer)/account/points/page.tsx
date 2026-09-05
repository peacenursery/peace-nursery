export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { getMyPointsSummary, getMyPointsHistory } from "@/lib/actions/loyalty";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  POINTS_REASON_LABELS,
  POINT_VALUE_PAISE,
  MIN_REDEEMABLE_POINTS,
  MAX_POINTS_SHARE_OF_SUBTOTAL,
} from "@/lib/constants";
import { Sparkles, TrendingDown, TrendingUp } from "lucide-react";

export const metadata = { title: "Peace Points" };

export default async function PointsPage() {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const [summary, history] = await Promise.all([
    getMyPointsSummary(),
    getMyPointsHistory(50),
  ]);

  const balance = summary?.balance ?? 0;
  const worthRupees = (balance * POINT_VALUE_PAISE) / 100;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <p className="pn-eyebrow text-pn-green-700">Peace Points</p>
        <h1 className="mt-3">What you have earned</h1>
        <p className="mt-3 text-muted-foreground">
          Points land when an order is delivered. Spend them on the next one.
        </p>
      </div>

        <div className="pn-band-pine relative flex items-center gap-5 overflow-hidden rounded-3xl p-6">
          {/* The one Marigold moment on this page. */}
          <span aria-hidden className="pn-sun -top-10 -right-6 size-32" />
          <span className="relative flex size-12 shrink-0 items-center justify-center rounded-xl bg-white/10">
            <Sparkles className="size-6 text-pn-marigold" aria-hidden />
          </span>
          <div className="relative">
            <p className="pn-editorial text-4xl leading-none font-semibold text-pn-cream tabular-nums">
              {balance.toLocaleString("en-IN")}
            </p>
            <p className="mt-1.5 text-sm text-muted-foreground">
              worth ₹{worthRupees.toLocaleString("en-IN")} at checkout
            </p>
            {summary?.expiringSoon && (
              <p className="mt-1 text-xs text-muted-foreground">
                {summary.expiringSoon.points.toLocaleString("en-IN")} expire on{" "}
                {summary.expiringSoon.on.toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </p>
            )}
          </div>
        </div>

        <div className="rounded-2xl bg-pn-ivory p-6 text-sm text-muted-foreground ring-1 ring-foreground/8">
          <p className="font-medium text-foreground">How it works</p>
          <ul className="mt-3 list-disc space-y-1 pl-5">
              <li>Points land when your order is marked delivered.</li>
              <li>
                Spend from {MIN_REDEEMABLE_POINTS} points upwards, on up to{" "}
                {Math.round(MAX_POINTS_SHARE_OF_SUBTOTAL * 100)}% of an order.
              </li>
              <li>They expire a year after you earn them.</li>
              <li>If an order is refunded, its points go back the way they came.</li>
          </ul>
        </div>

        <div className="space-y-3">
          <h2 className="text-xl">History</h2>
          {history.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
              Nothing yet — your first delivered order will start this off.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-2xl bg-pn-ivory ring-1 ring-foreground/8">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>What</TableHead>
                      <TableHead>Order</TableHead>
                      <TableHead>When</TableHead>
                      <TableHead className="text-right">Points</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {history.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="text-sm">
                          {POINTS_REASON_LABELS[row.reason] ?? row.reason}
                        </TableCell>
                        <TableCell className="text-sm">
                          {row.order ? (
                            <Link
                              className="underline underline-offset-2"
                              href={`/account/orders/${row.order.id}`}
                            >
                              {row.order.orderNumber}
                            </Link>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {row.createdAt.toLocaleDateString("en-IN")}
                        </TableCell>
                        <TableCell className="text-right">
                          {/* Direction carried by icon and sign, never colour alone. */}
                          <Badge
                            variant={row.delta >= 0 ? "secondary" : "outline"}
                            className="gap-1 tabular-nums"
                          >
                            {row.delta >= 0 ? (
                              <TrendingUp className="size-3" />
                            ) : (
                              <TrendingDown className="size-3" />
                            )}
                            {row.delta >= 0 ? `+${row.delta}` : row.delta}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
            </div>
          )}
        </div>
    </div>
  );
}
