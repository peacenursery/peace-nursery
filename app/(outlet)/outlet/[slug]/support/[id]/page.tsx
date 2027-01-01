export const dynamic = "force-dynamic";

import { notFound, redirect } from "next/navigation";
import { requireOutletPage } from "@/lib/outlet-guard";
import { getOutletTicket } from "@/lib/actions/support";
import { PageHeader } from "@/components/admin/page-header";
import { TextLink, dateTime } from "@/components/admin/detail-blocks";
import { StatusPill } from "@/components/shared/status-pill";
import { TicketConversation } from "@/components/admin/ticket-conversation";
import { ASKER_STATES, supportView } from "@/lib/support";

export default async function OutletTicketPage(props: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await props.params;
  const access = await requireOutletPage(slug);
  // Staff read it in the admin's support desk.
  if (access.viewer) redirect(`/admin/support/${id}`);
  // Checks the ticket is this outlet's before anything else is read.
  const ticket = await getOutletTicket(slug, id);
  if (!ticket) notFound();
  const state = ASKER_STATES[supportView(ticket.status)];

  return (
    <>
      <PageHeader
        title={ticket.subject}
        back={{ href: `/outlet/${slug}/support`, label: "All conversations" }}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <StatusPill status={ticket.status} label={state.label} tone={state.tone} />
            {ticket.order && (
              <span>
                About order{" "}
                <TextLink href={`/outlet/${slug}/orders?search=${encodeURIComponent(ticket.order.orderNumber)}`}>{ticket.order.orderNumber}</TextLink>
              </span>
            )}
            <span>
              Started by {ticket.user.name ?? "your team"}, {dateTime(ticket.createdAt)}
            </span>
          </span>
        }
      />
      <section aria-label="Conversation" className="max-w-3xl overflow-hidden rounded-3xl bg-pn-ivory">
        <TicketConversation className="h-[calc(100dvh-20rem)] min-h-[26rem]" ticketId={ticket.id} status={ticket.status} messages={ticket.messages} side="asker" kind="shop" />
      </section>
    </>
  );
}
