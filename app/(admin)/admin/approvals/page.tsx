export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { can, requireAdminOrRedirect } from "@/lib/auth-guard";
import { approvalQueue, type ApprovalKind } from "@/lib/admin/approvals";
import { OPEN_WITHDRAWALS } from "@/lib/constants";
import { timeAgo } from "@/components/admin/detail-blocks";
import { FilterTabs } from "@/components/admin/admin-pagination";
import { ApprovalQueue } from "@/components/admin/approval-queue";
import { EmptyRow, Notice, PageHeader, Panel } from "@/components/admin/page-header";
import { Button } from "@/components/ui/button";
import Link from "next/link";

const KINDS: Record<ApprovalKind, string> = {
  application: "New shops",
  product: "New products",
  listing: "Supply prices",
  request: "Changes",
  coupon: "Coupons",
};

/** Everything shops have sent in that waits on a yes or no: one queue, oldest first. */
export default async function ApprovalsPage(props: PageProps<"/admin/approvals">) {
  await requireAdminOrRedirect();
  const searchParams = (await props.searchParams) ?? {};
  const [publish, outlet, suspend, pays] = await Promise.all([
    can("product", "publish"),
    can("outlet", "update"),
    can("outlet", "suspend"),
    can("finance", "update"),
  ]);
  const kind = typeof searchParams.kind === "string" && searchParams.kind in KINDS ? (searchParams.kind as ApprovalKind) : undefined;
  const [{ items, counts }, withdrawals] = await Promise.all([
    approvalQueue({ publish, outlet, suspend }, kind),
    pays ? prisma.withdrawalRequest.count({ where: { status: { in: OPEN_WITHDRAWALS } } }) : 0,
  ]);
  const total = Object.values(counts).reduce((s, n) => s + n, 0);
  const shownOf = kind ? counts[kind] : total;

  return (
    <>
      <PageHeader title="Approvals" description="What shops have sent in, oldest first. They're told either way." />

      {withdrawals > 0 && (
        <Notice
          title={`${withdrawals} ${withdrawals === 1 ? "withdrawal is" : "withdrawals are"} waiting too`}
          action={
            <Button variant="outline" asChild className="h-11 md:h-9">
              <Link href="/admin/finance">Open Finance</Link>
            </Button>
          }
        >
          Money is approved and paid on the Finance page.
        </Notice>
      )}

      <Panel bodyClassName="p-0">
        <div className="px-5 py-4">
          <FilterTabs
            param="kind"
            label="Kind of request"
            allLabel={`All ${total}`}
            options={(Object.keys(KINDS) as ApprovalKind[])
              .filter((k) => counts[k] > 0 || k === kind)
              .map((k) => ({ value: k, label: KINDS[k], count: counts[k] }))}
            active={kind}
            pathname="/admin/approvals"
            searchParams={{}}
          />
        </div>
        {items.length === 0 ? (
          <div className="border-t border-pn-neutral-200">
            <EmptyRow message="All caught up" hint="New products, prices, areas and coupons from shops show up here." />
          </div>
        ) : (
          <ApprovalQueue items={items.map(({ at, ...i }) => ({ ...i, waiting: `sent ${timeAgo(at)}` }))} />
        )}
        {shownOf > items.length && (
          <p className="border-t border-pn-neutral-200 px-5 py-3.5 text-[0.8125rem] text-pn-neutral-650">
            Showing the oldest {items.length} of {shownOf}. The rest move up as you decide.
          </p>
        )}
      </Panel>
    </>
  );
}
