export const dynamic = "force-dynamic";

import Link from "next/link";
import { Plus } from "lucide-react";
import { ActionDialog } from "@/components/shared/action-dialog";
import { requireOutletPage } from "@/lib/outlet-guard";
import { EmptyRow, Notice, PageHeader } from "@/components/admin/page-header";
import { timeAgo } from "@/components/admin/detail-blocks";
import { NewSupportTicket } from "@/components/shared/new-support-ticket";
import { SupportList } from "@/components/shared/support-list";
import { AdminPagination, FilterTabs } from "@/components/admin/admin-pagination";
import { SearchInput } from "@/components/admin/search-input";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { ASKER_STATES, SUPPORT_VIEWS, type SupportView } from "@/lib/support";
import { pageSlice, safeEnum, safeQueryString } from "@/lib/validation";

/** The shop's line to Peace Nursery: payouts, listings, a stuck order, anything. */
export default async function OutletSupportPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const searchParams = (await props.searchParams) ?? {};
  const access = await requireOutletPage(slug);
  // Staff viewing the panel already have these conversations in the admin.
  if (access.viewer) {
    return (
      <>
        <PageHeader title="Support" />
        <Notice>
          This shop&apos;s conversations with Peace Nursery are in the admin, under{" "}
          <Link href="/admin/support?from=shop" className="underline underline-offset-2">Support</Link>.
        </Notice>
      </>
    );
  }
  const outletId = access.outlet.id;
  const pathname = `/outlet/${slug}/support`;
  const view = safeEnum(searchParams.view, ["reply", "waiting", "sorted", ""] as const, "");
  const q = safeQueryString(searchParams.search, 100);
  const at = pageSlice(searchParams.page, 20);
  const where: Prisma.SupportTicketWhereInput = {
    outletId,
    ...(view && { status: { in: [...SUPPORT_VIEWS[view]] } }),
    ...(q && {
      OR: [{ subject: { contains: q, mode: "insensitive" } }, { order: { orderNumber: { contains: q, mode: "insensitive" } } }],
    }),
  };

  const [tickets, total, groups] = await Promise.all([
    prisma.supportTicket.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      skip: at.skip,
      take: at.take,
      select: {
        id: true,
        subject: true,
        status: true,
        orderId: true,
        updatedAt: true,
        messages: { orderBy: { createdAt: "desc" }, take: 1, select: { isStaff: true, body: true } },
        _count: { select: { messages: { where: { isStaff: true, readByUser: false } } } },
      },
    }),
    prisma.supportTicket.count({ where }),
    prisma.supportTicket.groupBy({ by: ["status"], where: { outletId }, _count: { _all: true } }),
  ]);
  const countOf = (v: SupportView) => groups.filter((g) => (SUPPORT_VIEWS[v] as readonly string[]).includes(g.status)).reduce((n, g) => n + g._count._all, 0);
  const ask = (
    <ActionDialog label="Ask for help" icon={<Plus data-icon="inline-start" />} variant="default" size="lg" title="Ask Peace Nursery" description="A payout, a listing, an order, anything.">
      <NewSupportTicket slug={slug} />
    </ActionDialog>
  );

  return (
    <>
      <PageHeader title="Support" description="Talk to the Peace Nursery team. Everyone on your team can see these." actions={groups.length > 0 && ask} />
      <section aria-label="Conversations" className="max-w-3xl overflow-hidden rounded-3xl bg-pn-ivory">
        {groups.length > 0 && (
          <div className="space-y-3 border-b border-pn-neutral-200 p-4">
            <SearchInput placeholder="Subject or order number…" label="Search conversations" />
            <FilterTabs
              param="view"
              label="Filter conversations"
              options={(["waiting", "reply", "sorted"] as const).map((v) => ({ value: v, label: ASKER_STATES[v].label, count: countOf(v) }))}
              active={view}
              pathname={pathname}
              searchParams={searchParams}
            />
          </div>
        )}
        {tickets.length === 0 ? (
          groups.length > 0 ? (
            <EmptyRow message="Nothing matches that" hint="Clear the search or the filter to see everything." />
          ) : (
            <EmptyRow message="Stuck on something?" hint="Ask us about a payout, a listing or an order. We answer here." action={ask} />
          )
        ) : (
          <SupportList
            side="asker"
            href={(id) => `${pathname}/${id}`}
            rows={tickets.map((t) => ({
              id: t.id,
              subject: t.subject,
              status: t.status,
              kind: "shop",
              aboutOrder: !!t.orderId,
              last: t.messages[0] && { body: t.messages[0].body, mine: !t.messages[0].isStaff },
              when: timeAgo(t.updatedAt),
              unread: t._count.messages,
            }))}
          />
        )}
        <AdminPagination page={at.page} totalPages={at.pages(total)} total={total} pathname={pathname} searchParams={searchParams} noun={["conversation", "conversations"]} />
      </section>
    </>
  );
}
