export const dynamic = "force-dynamic";

import { ActionDialog } from "@/components/shared/action-dialog";
import { Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import {
  createOutletCoupon,
  deleteOutletCoupon,
  getOutletCoupons,
  setOutletCouponStatus,
  updateOutletCoupon,
} from "@/lib/actions/outlet-coupons";
import { EmptyRow, Notice, PageHeader, Panel } from "@/components/admin/page-header";
import {
  CouponStatusButton,
  DeleteCouponButton,
  EditCouponDialog,
  NewCouponForm,
} from "@/components/outlet/coupon-forms";
import { StatusPill } from "@/components/shared/status-pill";
import { SortableHead, readSort } from "@/components/admin/sortable-head";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { prisma } from "@/lib/prisma";
import { pageSlice } from "@/lib/validation";
import { OUTLET_COUPON_AUTO_APPROVE_MAX_FLAT, OUTLET_COUPON_AUTO_APPROVE_MAX_PERCENT } from "@/lib/constants";

const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/**
 * The shop's own coupons: codes it hands out that take money off its own
 * products. It funds them — each order's share comes off its wallet.
 */
export default async function OutletCouponsPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const search = (await props.searchParams) ?? {};
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_coupon", "manage")) notFound();

  if (access.outlet.type !== "PARTNER") {
    return (
      <>
        <PageHeader title="Coupons" />
        <Notice>This is a Peace Nursery outlet: it uses Peace Nursery&apos;s coupons.</Notice>
      </>
    );
  }

  if (access.viewer) {
    return (
      <>
        <PageHeader title="Coupons" />
        <Notice>
          Every shop&apos;s coupons are in the admin, under{" "}
          <Link href="/admin/coupons#shop-coupons" className="underline underline-offset-2">Coupons &amp; gift cards</Link>.
        </Notice>
      </>
    );
  }

  const at = pageSlice(search.page, 50);
  const sort = readSort(search, ["created", "code", "used", "ends", "status"] as const, ["created", "desc"]);
  const pathname = `/outlet/${slug}/coupons`;
  const [coupons, total] = await Promise.all([
    getOutletCoupons(slug, { skip: at.skip, take: at.take }, sort),
    prisma.commerceRule.count({ where: { ownerOutletId: access.outlet.id, type: "COUPON_RULE", status: { not: "ARCHIVED" } } }),
  ]);
  const head = { current: sort, pathname, searchParams: search };
  const now = new Date();

  return (
    <>
      <PageHeader
        title="Coupons"
        description="Discount codes to share with your customers. They work on everything you send: your own products and the Peace Nursery ones you deliver. You pay for the discount: it comes off your wallet on every order that uses one."
        actions={
          access.outlet.status === "ACTIVE" &&
          !access.viewer && (
            <ActionDialog
              label="New coupon"
              icon={<Plus data-icon="inline-start" />}
              variant="default"
              wide
              title="New coupon"
              description="A code your customers type at checkout."
            >
              <NewCouponForm
                create={createOutletCoupon.bind(null, slug)}
                spendLabel="Minimum spend with you (₹)"
                pendingMessage="A discount this big waits for Peace Nursery to approve it. We'll tell you when it's live."
                note={`Works on what you send. Commission is charged on the price after the discount. Over ${OUTLET_COUPON_AUTO_APPROVE_MAX_PERCENT}% (or ₹${OUTLET_COUPON_AUTO_APPROVE_MAX_FLAT}) off waits for Peace Nursery's OK.`}
              />
            </ActionDialog>
          )
        }
      />

      {access.outlet.status !== "ACTIVE" && <Notice>You can create coupons once your shop is live.</Notice>}

      <Panel title="Your coupons" bodyClassName="p-0">
        {coupons.length === 0 ? (
          <EmptyRow message="No coupons yet" hint="Use “New coupon”, then give the code to your customers." />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableHead label="Code" sortKey="code" {...head} />
                  <TableHead>Discount</TableHead>
                  <SortableHead label="Used" sortKey="used" align="right" {...head} />
                  <TableHead className="text-right">You paid</TableHead>
                  <SortableHead label="Ends" sortKey="ends" {...head} />
                  <SortableHead label="Status" sortKey="status" {...head} />
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {coupons.map((c) => {
                  const rules = c.conditions.rules ?? [];
                  const expired = c.endAt !== null && c.endAt < now;
                  return (
                    <TableRow key={c.id}>
                      <TableCell>
                        {c.code ? (
                          <Link
                            href={`/outlet/${slug}/coupons/${encodeURIComponent(c.code)}`}
                            className="font-mono font-semibold text-pn-green-700 underline-offset-4 hover:underline"
                          >
                            {c.code}
                          </Link>
                        ) : (
                          <span className="text-pn-neutral-500">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {c.action.type === "PERCENT_DISCOUNT" ? `${c.action.value}% off` : `${rupees(c.action.value)} off`}
                        <p className="text-xs text-pn-neutral-650">
                          {[
                            c.maximumDiscount && `up to ${rupees(c.maximumDiscount)}`,
                            c.minOrder && `on ${rupees(c.minOrder)}+ with you`,
                            rules.length > 1 && `${rules.length - 1} more condition${rules.length > 2 ? "s" : ""}`,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Any order"}
                        </p>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {c.usedCount}
                        {c.usageLimit ? <span className="text-pn-neutral-650"> / {c.usageLimit}</span> : null}
                        <p className="text-xs text-pn-neutral-650">{c.perUserLimit ?? "Any"} per customer</p>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{rupees(c.discountGiven)}</TableCell>
                      <TableCell className={expired ? "text-pn-neutral-650" : undefined}>
                        {c.endAt ? formatDate(c.endAt) : <span className="text-pn-neutral-650">No end date</span>}
                      </TableCell>
                      <TableCell>
                        <StatusPill
                          status={expired ? "EXPIRED" : c.status}
                          {...(c.status === "DRAFT" || c.status === "PENDING_APPROVAL"
                            ? { tone: "warning" as const, label: "Awaiting approval" }
                            : {})}
                          {...(c.status === "REJECTED" ? { tone: "danger" as const, label: "Not approved" } : {})}
                        />
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1.5">
                          {!expired && (c.status === "ACTIVE" || c.status === "PAUSED") && (
                            <CouponStatusButton
                              toggle={setOutletCouponStatus.bind(null, slug, {
                                ruleId: c.id,
                                status: c.status === "ACTIVE" ? "PAUSED" : "ACTIVE",
                              })}
                              active={c.status === "ACTIVE"}
                            />
                          )}
                          <EditCouponDialog
                            save={updateOutletCoupon.bind(null, slug, c.id)}
                            limited={c.usedCount > 0}
                            spendLabel="Minimum spend with you (₹)"
                            note="Commission is charged on the price after the discount."
                            initial={{
                              code: c.code,
                              type: c.action.type === "PERCENT_DISCOUNT" ? "PERCENT" : "FLAT",
                              value: c.action.value,
                              minOrder: c.minOrder,
                              maxDiscount: c.maximumDiscount,
                              usageLimit: c.usageLimit,
                              perUserLimit: c.perUserLimit,
                              endAt: c.endAt,
                            }}
                          />
                          <DeleteCouponButton remove={deleteOutletCoupon.bind(null, slug, c.id)} used={c.usedCount > 0} />
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <AdminPagination
              page={at.page}
              totalPages={at.pages(total)}
              total={total}
              pathname={pathname}
              searchParams={search}
              noun={["coupon", "coupons"]}
            />
          </>
        )}
      </Panel>
    </>
  );
}
