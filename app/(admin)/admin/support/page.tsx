export const dynamic = "force-dynamic";

import Link from "next/link";
import { redirect } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { getSupportQueue } from "@/lib/actions/support";
import { Button } from "@/components/ui/button";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { FilterTabs } from "@/components/admin/admin-pagination";
import { SearchInput } from "@/components/admin/search-input";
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

  const search = typeof searchParams?.search === "string" ? searchParams.search.trim().toLowerCase() : "";

  const [queue, counts] = await Promise.all([
    getSupportQueue(status),
    prisma.supportTicket.groupBy({ by: ["status"], _count: true }),
  ]);
  const countOf = new Map(counts.map((c) => [c.status, c._count]));
  // ponytail: searched in memory over the open queue; move into getSupportQueue if it grows large.
  const tickets = search
    ? queue.filter((t) =>
        `${t.subject} ${t.user?.name ?? ""} ${t.user?.email ?? ""} ${t.order?.orderNumber ?? ""} ${t.outlet?.name ?? ""}`
          .toLowerCase()
          .includes(search)
      )
    : queue;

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
                  <TableHead>Subject</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead className="hidden md:table-cell">Order</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Messages</TableHead>
                  <TableHead className="hidden md:table-cell">Updated</TableHead>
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
                      <TableCell className="hidden text-right tabular-nums md:table-cell">
                        {ticket._count.messages}
                      </TableCell>
                      <TableCell className="hidden text-sm whitespace-nowrap text-muted-foreground md:table-cell">
                        {ticket.updatedAt.toLocaleString("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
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
      </Panel>
    </>
  );
}
