export const dynamic = "force-dynamic";

import { notFound, redirect } from "next/navigation";
import { getTicket, getAssignableStaff } from "@/lib/actions/support";
import { TicketConversation, TicketStatusSelect } from "@/components/admin/ticket-conversation";
import { TicketAssign } from "@/components/admin/ticket-assign";
import { PageHeader, Panel } from "@/components/admin/page-header";
import { Facts, TextLink, dateTime, timeAgo } from "@/components/admin/detail-blocks";
import { StatusPill } from "@/components/shared/status-pill";
import { Label } from "@/components/ui/label";
import { can } from "@/lib/auth-guard";
import { SUPPORT_CHAT_ENABLED } from "@/lib/constants";

export default async function TicketPage(props: PageProps<"/admin/support/[id]">) {
  if (!SUPPORT_CHAT_ENABLED) redirect("/admin");

  const { id } = await props.params;

  // getTicket allows staff to read any ticket and scopes customers to their
  // own — the authorisation lives in the action, not here.
  const [ticket, staff, canSeeUsers, canSeeOrders, canSeeOutlets] = await Promise.all([
    getTicket(id),
    getAssignableStaff(),
    can("user", "read"),
    can("order", "read"),
    can("outlet", "read"),
  ]);
  if (!ticket) notFound();

  const who = ticket.user.name ?? ticket.user.email ?? "Customer";
  const otherLabel = ticket.outlet ? ticket.outlet.name : "Customer";
  const last = ticket.messages.at(-1);

  return (
    <>
      <PageHeader
        title={ticket.subject}
        back={{ href: "/admin/support", label: "Support" }}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <StatusPill
              status={ticket.status}
              label={ticket.status === "WAITING_CUSTOMER" ? "Waiting on customer" : undefined}
            />
            <span>
              {ticket.outlet ? `${ticket.outlet.name} (outlet) · ${who}` : who}
              {ticket.order && (
                <>
                  {" · order "}
                  <span className="font-mono">{ticket.order.orderNumber}</span>
                </>
              )}
              {" · opened "}
              {timeAgo(ticket.createdAt)}
            </span>
          </span>
        }
      />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Panel
          title="Conversation"
          description={`${ticket.messages.length} message${ticket.messages.length === 1 ? "" : "s"} with ${otherLabel}`}
          bodyClassName="p-0"
        >
          <TicketConversation
            className="rounded-none border-0 border-t"
            messagesClassName="h-[min(36rem,calc(100dvh-22rem))] min-h-80"
            statusControl={false}
            ticketId={ticket.id}
            status={ticket.status}
            messages={ticket.messages}
            otherLabel={otherLabel}
          />
        </Panel>

        <div className="space-y-4 lg:sticky lg:top-20">
          <Panel title="Handling">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-muted-foreground">Status</Label>
                <TicketStatusSelect ticketId={ticket.id} status={ticket.status} className="w-full" />
              </div>
              <TicketAssign ticketId={ticket.id} assignedTo={ticket.assignedTo} staff={staff} stacked />
            </div>
          </Panel>

          <Panel title="Details">
            <Facts
              items={[
                [
                  ticket.outlet ? "Written by" : "Customer",
                  <span key="who" className="block min-w-0">
                    {canSeeUsers ? (
                      <TextLink href={`/admin/customers/${ticket.userId}`} peek={{ kind: "customer", id: ticket.userId }}>
                        {ticket.user.name ?? "No name given"}
                      </TextLink>
                    ) : (
                      (ticket.user.name ?? "—")
                    )}
                    {ticket.user.email && (
                      <span className="block truncate text-xs font-normal text-pn-neutral-650" title={ticket.user.email}>
                        {ticket.user.email}
                      </span>
                    )}
                  </span>,
                ],
                [
                  "Outlet",
                  ticket.outlet && ticket.outletId ? (
                    canSeeOutlets ? (
                      <TextLink href={`/admin/outlets/${ticket.outletId}`} peek={{ kind: "outlet", id: ticket.outletId }}>
                        {ticket.outlet.name}
                      </TextLink>
                    ) : (
                      ticket.outlet.name
                    )
                  ) : null,
                ],
                [
                  "Order",
                  ticket.order && ticket.orderId ? (
                    canSeeOrders ? (
                      <TextLink href={`/admin/orders/${ticket.orderId}`} mono peek={{ kind: "order", id: ticket.orderId }}>
                        {ticket.order.orderNumber}
                      </TextLink>
                    ) : (
                      <span className="font-mono">{ticket.order.orderNumber}</span>
                    )
                  ) : (
                    <span className="font-normal text-pn-neutral-650">None linked</span>
                  ),
                ],
                ["Opened", dateTime(ticket.createdAt)],
                ["Last message", last ? `${timeAgo(last.createdAt)} · ${last.isStaff ? "us" : otherLabel}` : null],
                ["Closed", ticket.closedAt ? dateTime(ticket.closedAt) : null],
              ]}
            />
          </Panel>
        </div>
      </div>
    </>
  );
}
