export const dynamic = "force-dynamic";

import Link from "next/link";
import { redirect } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { getSupportQueue } from "@/lib/actions/support";
import { Button } from "@/components/ui/button";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/admin/status-pill";
import { FilterTabs } from "@/components/admin/admin-pagination";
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

  const tickets = await getSupportQueue(status);

  return (
    <>
      <PageHeader
        title="Support"
        description="Customer and outlet conversations, general or about an order. Your replies reach a customer's open chat instantly; an open conversation here refreshes every few seconds."
      />

      <Panel bodyClassName="p-0">
        <div className="border-b border-border p-4">
          <FilterTabs
            param="status"
            label="Filter by ticket status"
            options={STATUS_FILTERS}
            active={status}
            pathname="/admin/support"
            searchParams={searchParams}
          />
        </div>

        {tickets.length === 0 ? (
          <EmptyRow
            message="Nothing in this queue"
            hint={
              status
                ? "No tickets in that state. Clear the filter to see the rest."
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
                  <TableHead>Order</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Messages</TableHead>
                  <TableHead>Updated</TableHead>
                  <TableHead />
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
                      <TableCell className="font-mono text-xs">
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
                          tone={
                            ticket.status === "WAITING_CUSTOMER"
                              ? "info"
                              : undefined
                          }
                        />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {ticket._count.messages}
                      </TableCell>
                      <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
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
