export const dynamic = "force-dynamic";

import { ActionDialog } from "@/components/shared/action-dialog";
import { Plus } from "lucide-react";
import Link from "next/link";
import { requireOutletPage } from "@/lib/outlet-guard";
import { EmptyRow, Notice, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { NewOutletTicket } from "@/components/outlet/new-outlet-ticket";
import { AdminPagination, FilterTabs } from "@/components/admin/admin-pagination";
import { SearchInput } from "@/components/admin/search-input";
import { SortableHead, readSort } from "@/components/admin/sortable-head";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { pageSlice, safeEnum, safeQueryString } from "@/lib/validation";

const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Ticket statuses as an outlet thinks of them: with Peace Nursery, answered, or done. */
const VIEWS = {
  open: { label: "Waiting on us", statuses: ["OPEN", "ASSIGNED", "IN_PROGRESS"] },
  replied: { label: "Replied", statuses: ["WAITING_CUSTOMER"] },
  closed: { label: "Closed", statuses: ["RESOLVED", "CLOSED"] },
} as const;
const SORTS = ["subject", "status", "updated", "created"] as const;

/** The outlet's line to Peace Nursery: payouts, listings, a stuck order, anything. */
export default async function OutletSupportPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const search = (await props.searchParams) ?? {};
  const access = await requireOutletPage(slug);
  // Staff viewing the panel already have these conversations in the admin.
  if (access.viewer) {
    return (
      <>
        <PageHeader title="Support" />
        <Notice>
          This outlet&apos;s conversations with Peace Nursery are in the admin, under{" "}
          <Link href="/admin/support" className="underline underline-offset-2">Support</Link>.
        </Notice>
      </>
    );
  }
  const outletId = access.outlet.id;
  const pathname = `/outlet/${slug}/support`;
  const view = safeEnum(search.view, ["open", "replied", "closed", ""] as const, "");
  const q = safeQueryString(search.search, 100);
  const sort = readSort(search, SORTS, ["updated", "desc"]);
  const at = pageSlice(search.page, 50);

  const where: Prisma.SupportTicketWhereInput = {
    outletId,
    ...(view && { status: { in: [...VIEWS[view].statuses] } }),
    ...(q && {
      OR: [
        { subject: { contains: q, mode: "insensitive" } },
        { order: { orderNumber: { contains: q, mode: "insensitive" } } },
      ],
    }),
  };
  const orderBy: Prisma.SupportTicketOrderByWithRelationInput[] = [
    sort.key === "subject"
      ? { subject: sort.dir }
      : sort.key === "status"
        ? { status: sort.dir }
        : sort.key === "created"
          ? { createdAt: sort.dir }
          : { updatedAt: sort.dir },
    { id: "desc" },
  ];

  const [tickets, total, groups] = await Promise.all([
    prisma.supportTicket.findMany({
      where,
      orderBy,
      skip: at.skip,
      take: at.take,
      select: {
        id: true,
        subject: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        user: { select: { name: true } },
        order: { select: { orderNumber: true } },
        // The last message says who spoke last; a reply bumps updatedAt.
        messages: { orderBy: { createdAt: "desc" }, take: 1, select: { isStaff: true } },
        _count: { select: { messages: { where: { isStaff: true, readByUser: false } } } },
      },
    }),
    prisma.supportTicket.count({ where }),
    prisma.supportTicket.groupBy({ by: ["status"], where: { outletId }, _count: { _all: true } }),
  ]);
  const byStatus = new Map(groups.map((g) => [g.status, g._count._all]));
  const countOf = (statuses: readonly string[]) => statuses.reduce((s, x) => s + (byStatus.get(x) ?? 0), 0);
  const anyTickets = groups.length > 0;
  const head = { current: sort, pathname, searchParams: search };

  return (
    <>
      <PageHeader
        title="Support"
        description="Talk to the Peace Nursery team. Everyone on your team can see these conversations."
        actions={
          !access.viewer && (
            <ActionDialog
              label="New conversation"
              icon={<Plus data-icon="inline-start" />}
              variant="default"
              title="New conversation"
              description="A payout, a listing, an order, anything."
            >
              <NewOutletTicket slug={slug} />
            </ActionDialog>
          )
        }
      />

      <Panel title="Conversations" bodyClassName="p-0">
        {anyTickets && (
          <div className="space-y-3 border-y border-border px-5 py-4">
            <SearchInput placeholder="Subject or order number…" label="Search conversations" />
            <FilterTabs
              param="view"
              label="Filter conversations"
              options={Object.entries(VIEWS).map(([value, v]) => ({ value, label: v.label, count: countOf(v.statuses) }))}
              active={view}
              pathname={pathname}
              searchParams={search}
            />
          </div>
        )}
        {tickets.length === 0 ? (
          anyTickets ? (
            <EmptyRow message="No conversations match that" hint="Clear the search or the filter to see everything." />
          ) : (
            <EmptyRow message="No conversations yet" hint="Start one above: a payout, a listing, an order, anything." />
          )
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableHead label="Subject" sortKey="subject" {...head} />
                  <TableHead className="hidden md:table-cell">Order</TableHead>
                  <SortableHead label="Status" sortKey="status" {...head} />
                  <SortableHead label="Last reply" sortKey="updated" {...head} />
                  <SortableHead label="Started" sortKey="created" className="hidden md:table-cell" {...head} />
                </TableRow>
              </TableHeader>
              <TableBody>
                {tickets.map((t) => {
                  const unread = t._count.messages;
                  return (
                    <TableRow key={t.id} className={unread ? "bg-pn-info-tint/40" : undefined}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/outlet/${slug}/support/${t.id}`}
                            className={`block max-w-md min-w-48 truncate text-pn-green-700 underline-offset-4 hover:underline ${unread ? "font-semibold" : "font-medium"}`}
                          >
                            {t.subject}
                          </Link>
                          {unread > 0 && <StatusPill status="UNREAD" tone="info" label={`${unread} new`} />}
                        </div>
                        <p className="text-xs text-pn-neutral-650">by {t.user.name ?? "your team"}</p>
                      </TableCell>
                      <TableCell className="hidden font-mono text-sm md:table-cell">
                        {t.order ? (
                          <Link
                            href={`/outlet/${slug}/orders?search=${encodeURIComponent(t.order.orderNumber)}`}
                            className="text-pn-green-700 underline-offset-4 hover:underline"
                          >
                            {t.order.orderNumber}
                          </Link>
                        ) : (
                          <span className="text-pn-neutral-500">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <StatusPill status={t.status} label={t.status === "WAITING_CUSTOMER" ? "Replied" : undefined} />
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {date.format(t.updatedAt)}
                        {t.messages[0] && (
                          <p className="text-xs text-pn-neutral-650">{t.messages[0].isStaff ? "Peace Nursery" : "Your team"}</p>
                        )}
                      </TableCell>
                      <TableCell className="hidden text-pn-neutral-650 tabular-nums md:table-cell">{date.format(t.createdAt)}</TableCell>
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
              noun={["conversation", "conversations"]}
            />
          </>
        )}
      </Panel>
    </>
  );
}
