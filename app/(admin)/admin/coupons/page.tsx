export const dynamic = "force-dynamic";

import Link from "next/link";
import { Settings2 } from "lucide-react";
import { can } from "@/lib/auth-guard";
import { pauseRule, publishRule } from "@/lib/actions/rules";
import { createStoreCoupon, getShopCoupons, getStoreCoupons, setShopCouponStatus } from "@/lib/actions/coupons";
import { EntityPeek } from "@/components/shared/entity-peek";
import { getGiftCards } from "@/lib/actions/gift-cards";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { EmptyRow, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { NewCouponForm } from "@/components/outlet/coupon-forms";
import { CouponList } from "@/components/shared/coupon-list";
import { IssueGiftCardDialog, GiftCardRowActions } from "@/components/admin/gift-card-dialog";
import { formatDate } from "@/lib/utils";
import { safePageNumber } from "@/lib/validation";
import { ADMIN_ITEMS_PER_PAGE } from "@/lib/constants";
import { AdminPagination } from "@/components/admin/admin-pagination";

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/**
 * Discount codes and gift cards in one place, in plain words. The rule
 * builder (/admin/rules) is still there for anything this can't say.
 */
export default async function CouponsPage(props: PageProps<"/admin/coupons">) {
  const searchParams = (await props.searchParams) ?? {};
  const couponPage = safePageNumber(searchParams.page);
  const cardPage = safePageNumber(searchParams.cardsPage);
  const shopPage = safePageNumber(searchParams.shopPage);
  const [couponAccess, giftAccess] = await Promise.all([can("coupon", "read"), can("order", "read")]);
  const [couponData, cardData, shopData] = await Promise.all([
    couponAccess ? getStoreCoupons(couponPage) : null,
    giftAccess ? getGiftCards(cardPage) : null,
    couponAccess ? getShopCoupons(shopPage) : null,
  ]);
  const coupons = couponData?.rows ?? [];
  const cards = cardData?.rows ?? [];
  const pages = (total: number) => Math.max(1, Math.ceil(total / ADMIN_ITEMS_PER_PAGE));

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
        {couponAccess && <StatTile label="Coupons live" value={couponData?.live ?? 0} />}
        {couponAccess && <StatTile label="Discount given" value={inr(Math.round(couponData?.given ?? 0))} hint="By Peace Nursery coupons" />}
        {giftAccess && <StatTile label="Gift cards active" value={cardData?.active ?? 0} />}
        {giftAccess && <StatTile label="Gift card balance" value={inr(cardData?.outstanding ?? 0)} hint="Unspent, already promised" />}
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
                <>
                  <Button variant="ghost" size="sm" asChild>
                    <Link href={`/admin/coupons/${encodeURIComponent(c.code)}`}>Sales</Link>
                  </Button>
                  <Button variant="ghost" size="sm" asChild>
                    <Link href={`/admin/rules/${c.id}`}>{c.status === "DRAFT" ? "Get approval" : "Details"}</Link>
                  </Button>
                </>
              )}
            />
            <AdminPagination
              page={couponPage}
              totalPages={pages(couponData?.total ?? 0)}
              total={couponData?.total ?? 0}
              pathname="/admin/coupons"
              searchParams={searchParams}
              noun={["coupon", "coupons"]}
            />
          </Panel>
        </>
      )}

      {couponAccess && (
        <div id="shop-coupons" className="scroll-mt-20">
          <Panel
            title="Shop coupons"
            description="Codes partner nurseries run on what they sell. The shop pays for the discount. Pause one here and it stops at once; big ones wait on Approvals."
            bodyClassName="p-0"
          >
            <CouponList
              coupons={shopData?.rows ?? []}
              toggleFor={(c) =>
                setShopCouponStatus.bind(null, { ruleId: c.id, status: c.status === "ACTIVE" ? "PAUSED" : "ACTIVE" })
              }
              emptyHint="When a partner nursery makes a coupon it shows up here."
              extra={(c) => {
                const outlet = shopData?.rows.find((r) => r.id === c.id)?.outlet;
                return outlet ? (
                  <EntityPeek kind="outlet" id={outlet.id} href={`/admin/outlets/${outlet.id}`} className="text-sm hover:underline">
                    {outlet.name}
                  </EntityPeek>
                ) : null;
              }}
            />
            <AdminPagination
              page={shopPage}
              totalPages={pages(shopData?.total ?? 0)}
              total={shopData?.total ?? 0}
              pathname="/admin/coupons"
              searchParams={searchParams}
              param="shopPage"
              noun={["shop coupon", "shop coupons"]}
            />
          </Panel>
        </div>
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
            <AdminPagination
              page={cardPage}
              totalPages={pages(cardData?.total ?? 0)}
              total={cardData?.total ?? 0}
              pathname="/admin/coupons"
              searchParams={searchParams}
              param="cardsPage"
              noun={["gift card", "gift cards"]}
            />
          </Panel>
        </div>
      )}
    </>
  );
}
