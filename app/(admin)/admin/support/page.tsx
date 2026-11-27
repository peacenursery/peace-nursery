export const dynamic = "force-dynamic";

import Link from "next/link";
import { redirect } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { getSupportQueue } from "@/lib/actions/support";
import { Button } from "@/components/ui/button";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { AdminPagination, FilterTabs } from "@/components/admin/admin-pagination";
import { SearchInput } from "@/components/admin/search-input";
import { SortableHead, readSort } from "@/components/admin/sortable-head";
import { formatDate } from "@/lib/utils";
import { dateTime, timeAgo } from "@/components/admin/detail-blocks";
import { prisma } from "@/lib/prisma";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requirePermissionOrRedirect } from "@/lib/auth-guard";
import { SUPPORT_CHAT_ENABLED } from "@/lib/constants";

const STATUS_FILTERS = [
  { label: "Open", value: "OPEN" },
  { label: "In progress", value: "IN_PROGRESS" },
  { label: "Waiting on customer", value: "WAITING_CUSTOMER" },
  { label: "Resolved", value: "RESOLVED" },
  { label: "Closed", value: "CLOSED" },
];

export default async function SupportPage(props: PageProps<"/admin/support">) {
  if (!SUPPORT_CHAT_ENABLED) redirect("/admin");

  // getSupportQueue() calls requirePermission("support","read"), which throws.
  // A throw during render
  // lands in the error boundary, so a staff member missing just this one grant
  // saw "something went wrong" rather than being told they lack access. Checking
  // up front bounces them to /admin instead.
  await requirePermissionOrRedirect("support", "read");

  const searchParams = (await props.searchParams) ?? {};
  const status = (searchParams?.status as string) ?? undefined;

  const search = typeof searchParams?.search === "string" ? searchParams.search : "";
  const who = searchParams?.who === "mine" || searchParams?.who === "unassigned" ? searchParams.who : "";

  const sort = readSort(searchParams, ["updated", "created", "subject", "status"] as const, ["updated", "desc"]);
  const sortProps = { current: sort, pathname: "/admin/support", searchParams };
  const [queue, counts] = await Promise.all([
    getSupportQueue(status, { search, page: searchParams.page, mine: who === "mine", unassigned: who === "unassigned", sort }),
    prisma.supportTicket.groupBy({ by: ["status"], _count: true }),
  ]);
  const countOf = new Map(counts.map((c) => [c.status, c._count]));
  const assignees = [...new Set(queue.rows.map((t) => t.assignedTo).filter((id): id is string => !!id))];
  const staffName = new Map(
    (await prisma.user.findMany({ where: { id: { in: assignees } }, select: { id: true, name: true, email: true } })).map((u) => [
      u.id,
      u.name ?? u.email ?? "Staff",
    ])
  );
  const tickets = queue.rows;

  return (
    <>
      <PageHeader
        title="Support"
        description="Customer and outlet conversations. Replies reach the customer's chat instantly."
      />

      <Panel bodyClassName="p-0">
        <div className="space-y-3 border-b border-border px-5 py-4">
          <SearchInput placeholder="Subject, customer, order or outlet…" label="Search conversations" />
          {/* "All" means everything not closed: getSupportQueue hides closed ones. */}
          <FilterTabs
            param="who"
            label="Whose conversations"
            allLabel="Everyone's"
            options={[
              { value: "mine", label: "Mine" },
              { value: "unassigned", label: "Unassigned" },
            ]}
            active={who}
            pathname="/admin/support"
            searchParams={searchParams}
          />
          <FilterTabs
            param="status"
            label="Filter by ticket status"
            options={STATUS_FILTERS.map((f) => ({ ...f, count: countOf.get(f.value) ?? 0 }))}
            active={status}
            pathname="/admin/support"
            searchParams={searchParams}
          />
        </div>

        {tickets.length === 0 ? (
          <EmptyRow
            message={status || search ? "Nothing matches that" : "No conversations yet"}
            hint={
              status || search
                ? "Clear the search or the filter to see the rest."
                : "Tickets appear here when a customer opens the chat widget."
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableHead label="Subject" sortKey="subject" {...sortProps} />
                  <TableHead>Customer</TableHead>
                  <TableHead className="hidden md:table-cell">Order</TableHead>
                  <SortableHead label="Status" sortKey="status" {...sortProps} />
                  <TableHead className="hidden lg:table-cell">With</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Messages</TableHead>
                  <SortableHead label="Opened" sortKey="created" {...sortProps} className="hidden 2xl:table-cell" />
                  <SortableHead label="Updated" sortKey="updated" {...sortProps} className="hidden md:table-cell" />
                  <TableHead className="w-[1%]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {tickets.map((ticket) => {
                  const unread = ticket.messages.length;
                  return (
                    <TableRow key={ticket.id}>
                      <TableCell className="font-medium">
                        <Link
                          href={`/admin/support/${ticket.id}`}
                          className="hover:underline"
                        >
                          {ticket.subject}
                        </Link>
                        {unread > 0 && (
                          <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-pn-marigold px-2 py-0.5 text-xs font-semibold text-pn-charcoal">
                            <MessageCircle className="size-3" aria-hidden />
                            {unread} new
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm">
                        {ticket.outlet && (
                          <span className="mr-1.5 rounded-full bg-pn-sage-100 px-2 py-0.5 text-xs font-medium text-pn-green-700">
                            {ticket.outlet.name}
                          </span>
                        )}
                        {ticket.user.name ?? ticket.user.email}
                      </TableCell>
                      <TableCell className="hidden font-mono text-xs md:table-cell">
                        {ticket.order?.orderNumber ?? "—"}
                      </TableCell>
                      <TableCell>
                        <StatusPill
                          status={ticket.status}
                          label={
                            ticket.status === "WAITING_CUSTOMER"
                              ? "Waiting on customer"
                              : undefined
                          }
                        />
                      </TableCell>
                      <TableCell className="hidden text-sm lg:table-cell">
                        {ticket.assignedTo ? (staffName.get(ticket.assignedTo) ?? "Staff") : <span className="text-muted-foreground">Nobody yet</span>}
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums md:table-cell">
                        {ticket._count.messages}
                      </TableCell>
                      <TableCell className="hidden text-sm whitespace-nowrap text-muted-foreground 2xl:table-cell">
                        {formatDate(ticket.createdAt)}
                      </TableCell>
                      <TableCell className="hidden text-sm whitespace-nowrap text-muted-foreground md:table-cell">
                        <time dateTime={ticket.updatedAt.toISOString()} title={dateTime(ticket.updatedAt)}>
                          {timeAgo(ticket.updatedAt)}
                        </time>
                      </TableCell>
                      <TableCell>
                        <Button variant="outline" size="sm" asChild>
                          <Link href={`/admin/support/${ticket.id}`}>
                            Open
                            <span className="sr-only">
                              {" "}
                              ticket: {ticket.subject}
                            </span>
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
        <AdminPagination
          page={queue.page}
          totalPages={queue.totalPages}
          total={queue.total}
          pathname="/admin/support"
          searchParams={searchParams}
          noun={["conversation", "conversations"]}
        />
      </Panel>
    </>
  );
}
