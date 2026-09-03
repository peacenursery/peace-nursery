export const dynamic = "force-dynamic";

import Link from "next/link";
import { Info } from "lucide-react";
import { getCoupons } from "@/lib/actions/coupons";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CouponDialog, CouponRowActions } from "@/components/admin/coupon-dialog";

export default async function CouponsPage() {
  const coupons = await getCoupons();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl font-semibold">Coupons</h2>
        <CouponDialog />
      </div>

      <div className="flex gap-3 rounded-lg border bg-muted/50 p-4 text-sm">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p className="text-muted-foreground">
          These are legacy coupons. Coupons built on the commerce rule engine —
          with conditions, scopes and stacking — are managed under{" "}
          <Link href="/admin/rules" className="font-medium text-foreground underline">
            Rules
          </Link>
          . A code created here will not appear there, and vice versa.
        </p>
      </div>

      <Card>
        <CardHeader />
        <CardContent>
          {coupons.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No legacy coupons
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Value</TableHead>
                  <TableHead className="text-right">Min cart</TableHead>
                  <TableHead className="text-right">Max discount</TableHead>
                  <TableHead>Mode</TableHead>
                  <TableHead className="text-right">Used</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {coupons.map((coupon) => (
                  <TableRow key={coupon.id}>
                    <TableCell className="font-mono font-medium">
                      {coupon.code}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{coupon.type}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {coupon.type === "PERCENTAGE"
                        ? `${Number(coupon.value)}%`
                        : `₹${Number(coupon.value)}`}
                    </TableCell>
                    <TableCell className="text-right">
                      {coupon.minCartValue != null
                        ? `₹${Number(coupon.minCartValue)}`
                        : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      {coupon.maxDiscount != null
                        ? `₹${Number(coupon.maxDiscount)}`
                        : "—"}
                    </TableCell>
                    <TableCell className="text-sm">
                      {coupon.commerceMode ?? "BOTH"}
                    </TableCell>
                    <TableCell className="text-right">
                      {coupon._count.orders}
                      {coupon.usageLimit != null ? ` / ${coupon.usageLimit}` : ""}
                    </TableCell>
                    <TableCell>
                      <Badge variant={coupon.isActive ? "default" : "secondary"}>
                        {coupon.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <CouponRowActions
                        id={coupon.id}
                        code={coupon.code}
                        isActive={coupon.isActive}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
