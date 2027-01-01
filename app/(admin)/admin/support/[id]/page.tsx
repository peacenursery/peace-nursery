export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { auth } from "@/lib/auth";
import { getTicket, getAssignableStaff } from "@/lib/actions/support";
import { SupportDesk } from "@/components/admin/support-desk";
import { TicketActions, TicketConversation } from "@/components/admin/ticket-conversation";
import { TicketAssign } from "@/components/admin/ticket-assign";
import { Facts, TextLink, dateTime } from "@/components/admin/detail-blocks";
import { StatusPill } from "@/components/shared/status-pill";
import { can, requirePermissionOrRedirect } from "@/lib/auth-guard";
import { SUPPORT_CHAT_ENABLED } from "@/lib/constants";
import { STAFF_STATES, supportKind, supportView } from "@/lib/support";

const KIND_LABEL = { customer: "Customer", shop: "Shop", rider: "Delivery person" };

export default async function TicketPage(props: PageProps<"/admin/support/[id]">) {
  if (!SUPPORT_CHAT_ENABLED) redirect("/admin");
  await requirePermissionOrRedirect("support", "read");

  const [{ id }, searchParams, session] = await Promise.all([props.params, props.searchParams, auth()]);
  const [ticket, staff, canReply, canSeeUsers, canSeeOrders, canSeeOutlets] = await Promise.all([
    getTicket(id),
    getAssignableStaff(),
    can("support", "reply"),
    can("user", "read"),
    can("order", "read"),
    can("outlet", "read"),
  ]);
  if (!ticket) notFound();

  const me = session!.user!.id!;
  const kind = supportKind(ticket);
  const person = ticket.user.name ?? ticket.user.email ?? KIND_LABEL[kind];
  const otherLabel = ticket.outlet?.name ?? person;
  const state = STAFF_STATES[supportView(ticket.status)];
  const view = typeof searchParams?.view === "string" ? `?view=${encodeURIComponent(searchParams.view)}` : "";

  return (
    <SupportDesk searchParams={searchParams ?? {}} openId={ticket.id}>
      <section aria-labelledby="ticket-title" className="flex min-h-0 flex-col overflow-hidden rounded-3xl bg-pn-ivory max-lg:h-[calc(100dvh-6.5rem)]">
        <header className="space-y-3 border-b border-pn-neutral-200 p-4 sm:px-5">
          <div className="flex items-start gap-2">
            <Link href={`/admin/support${view}`} aria-label="All conversations" className="-ml-2 grid size-11 shrink-0 place-items-center rounded-xl hover:bg-pn-sage-100 lg:hidden">
              <ChevronLeft className="size-5" aria-hidden />
            </Link>
            <div className="min-w-0 flex-1">
              <h2 id="ticket-title" className="text-lg leading-snug font-bold [overflow-wrap:anywhere]">
                {ticket.subject}
              </h2>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-pn-neutral-650">
                <StatusPill status={ticket.status} label={state.label} tone={state.tone} />
                <span>
                  {KIND_LABEL[kind]}: <b className="font-semibold text-foreground">{otherLabel}</b>
                </span>
                {ticket.order && ticket.orderId && (
                  <span>
                    · order{" "}
                    {canSeeOrders ? (
                      <TextLink href={`/admin/orders/${ticket.orderId}`} peek={{ kind: "order", id: ticket.orderId }}>
                        {ticket.order.orderNumber}
                      </TextLink>
                    ) : (
                      ticket.order.orderNumber
                    )}
                  </span>
                )}
              </p>
            </div>
            {canReply && (
              <div className="max-md:hidden">
                <TicketActions ticketId={ticket.id} status={ticket.status} mine={ticket.assignedTo === me} me={me} />
              </div>
            )}
          </div>
          {canReply && (
            <div className="md:hidden">
              <TicketActions ticketId={ticket.id} status={ticket.status} mine={ticket.assignedTo === me} me={me} />
            </div>
          )}
          <details className="text-sm">
            <summary className="inline-flex min-h-9 cursor-pointer items-center font-semibold text-pn-green-700 underline-offset-4 hover:underline">Details and who has it</summary>
            <div className="grid gap-4 pt-2 sm:grid-cols-2">
              <Facts
                items={[
                  [
                    ticket.outlet ? "Written by" : KIND_LABEL[kind],
                    canSeeUsers ? (
                      <TextLink key="who" href={`/admin/customers/${ticket.userId}`} peek={{ kind: "customer", id: ticket.userId }}>
                        {person}
                      </TextLink>
                    ) : (
                      person
                    ),
                  ],
                  [
                    "Shop",
                    ticket.outlet && ticket.outletId && canSeeOutlets ? (
                      <TextLink key="shop" href={`/admin/outlets/${ticket.outletId}`} peek={{ kind: "outlet", id: ticket.outletId }}>
                        {ticket.outlet.name}
                      </TextLink>
                    ) : (
                      ticket.outlet?.name
                    ),
                  ],
                  ["Started", dateTime(ticket.createdAt)],
                  ["Closed", ticket.closedAt && dateTime(ticket.closedAt)],
                ]}
              />
              {canReply && <TicketAssign ticketId={ticket.id} assignedTo={ticket.assignedTo} staff={staff} stacked />}
            </div>
          </details>
        </header>
        <TicketConversation className="flex-1" ticketId={ticket.id} status={ticket.status} messages={ticket.messages} side="staff" kind={kind} otherLabel={otherLabel} />
      </section>
    </SupportDesk>
  );
}
