export const dynamic = "force-dynamic";

import Link from "next/link";
import { Settings2 } from "lucide-react";
import { can } from "@/lib/auth-guard";
import { pauseRule, publishRule } from "@/lib/actions/rules";
import { createStoreCoupon, getStoreCoupons } from "@/lib/actions/coupons";
import { getGiftCards } from "@/lib/actions/gift-cards";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { EmptyRow, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { NewCouponForm } from "@/components/outlet/coupon-forms";
import { CouponList } from "@/components/shared/coupon-list";
import { IssueGiftCardDialog, GiftCardRowActions } from "@/components/admin/gift-card-dialog";
import { formatDate } from "@/lib/utils";

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/**
 * Discount codes and gift cards in one place, in plain words. The rule
 * builder (/admin/rules) is still there for anything this can't say.
 */
export default async function CouponsPage() {
  const [couponAccess, giftAccess] = await Promise.all([can("coupon", "read"), can("order", "read")]);
  const [coupons, cards] = await Promise.all([
    couponAccess ? getStoreCoupons() : Promise.resolve([]),
    giftAccess ? getGiftCards() : Promise.resolve([]),
  ]);

  const live = coupons.filter((c) => c.status === "ACTIVE" && !(c.endAt && c.endAt < new Date())).length;
  const given = coupons.reduce((s, c) => s + c.discountGiven, 0);
  const outstanding = cards.filter((c) => c.status === "ACTIVE").reduce((s, c) => s + c.balance, 0);

  return (
    <>
      <PageHeader
        title="Coupons & gift cards"
        description="A coupon takes money off an order. A gift card is money the shopper already has, spent at checkout."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/admin/rules">
              <Settings2 data-icon="inline-start" />
              Advanced rules
            </Link>
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {couponAccess && <StatTile label="Coupons live" value={live} />}
        {couponAccess && <StatTile label="Discount given" value={inr(Math.round(given))} hint="By Peace Nursery coupons" />}
        {giftAccess && <StatTile label="Gift cards active" value={cards.filter((c) => c.status === "ACTIVE" && c.balance > 0).length} />}
        {giftAccess && <StatTile label="Gift card balance" value={inr(outstanding)} hint="Unspent, already promised" />}
      </div>

      {couponAccess && (
        <>
          <Panel title="New coupon" description="Works on the whole cart, Peace Nursery and shop products alike. Peace Nursery pays for the discount.">
            <NewCouponForm
              create={createStoreCoupon}
              canShowInCart
              note="Need a coupon for one category, certain days, or free delivery? Use Advanced rules."
            />
          </Panel>

          <Panel title="Coupons" bodyClassName="p-0">
            <CouponList
              coupons={coupons}
              toggleFor={(c) => (c.status === "ACTIVE" ? pauseRule : publishRule).bind(null, c.id)}
              emptyHint="Create one above, then share the code or show it in the cart."
              extra={(c) => (
                <Button variant="ghost" size="sm" asChild>
                  <Link href={`/admin/rules/${c.id}`}>{c.status === "DRAFT" ? "Get approval" : "Details"}</Link>
                </Button>
              )}
            />
          </Panel>
        </>
      )}

      {giftAccess && (
        <div id="gift-cards" className="scroll-mt-20">
          <Panel title="Gift cards" actions={<IssueGiftCardDialog />} bodyClassName="p-0">
            {cards.length === 0 ? (
              <EmptyRow message="No gift cards issued yet" hint="Issue one to get a code with a balance a shopper can spend at checkout." />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Issued to</TableHead>
                    <TableHead className="text-right">Value</TableHead>
                    <TableHead className="text-right">Left</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Expires</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cards.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-mono text-xs">{c.code}</TableCell>
                      <TableCell className="text-sm">{c.issuedToEmail ?? <span className="text-muted-foreground">—</span>}</TableCell>
                      <TableCell className="text-right tabular-nums">{inr(c.initialAmount)}</TableCell>
                      <TableCell className="text-right tabular-nums">{inr(c.balance)}</TableCell>
                      <TableCell>
                        {/* A fully spent active card is neither usable nor cancelled. */}
                        {c.balance <= 0 && c.status === "ACTIVE" ? (
                          <StatusPill status="SPENT" tone="neutral" label="Fully spent" />
                        ) : (
                          <StatusPill status={c.status} />
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{c.expiresAt ? formatDate(c.expiresAt) : "Never"}</TableCell>
                      <TableCell className="text-right">
                        <GiftCardRowActions id={c.id} status={c.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
