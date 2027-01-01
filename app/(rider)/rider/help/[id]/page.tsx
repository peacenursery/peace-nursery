export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { getTicket } from "@/lib/actions/support";
import { PageHeader } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { TicketConversation } from "@/components/admin/ticket-conversation";
import { ASKER_STATES, supportView } from "@/lib/support";

export default async function RiderTicketPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  // "asker": their own only, even when they're also Peace Nursery staff.
  const ticket = await getTicket(id, "asker");
  if (!ticket?.fromRider) notFound();
  const state = ASKER_STATES[supportView(ticket.status)];

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader
        title={ticket.subject}
        back={{ href: "/rider/help", label: "Help" }}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusPill status={ticket.status} label={state.label} tone={state.tone} />
            {ticket.order && <span>About {ticket.order.orderNumber}</span>}
          </span>
        }
      />
      <section aria-label="Conversation" className="overflow-hidden rounded-3xl bg-pn-ivory shadow-pn-xs">
        <TicketConversation className="h-[calc(100dvh-20rem)] min-h-[24rem]" ticketId={ticket.id} status={ticket.status} messages={ticket.messages} side="asker" kind="rider" />
      </section>
    </div>
  );
}
