export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { requireOutletPage } from "@/lib/outlet-guard";
import { getOutletTicket } from "@/lib/actions/support";
import { PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { TicketConversation } from "@/components/admin/ticket-conversation";

export default async function OutletTicketPage(props: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await props.params;
  await requireOutletPage(slug);
  const ticket = await getOutletTicket(slug, id);
  if (!ticket) notFound();

  return (
    <>
      <PageHeader
        title={ticket.subject}
        back={{ href: `/outlet/${slug}/support`, label: "All conversations" }}
        description={`Started by ${ticket.user.name ?? "your team"}`}
        actions={<StatusPill status={ticket.status} label={ticket.status === "WAITING_CUSTOMER" ? "Replied" : undefined} />}
      />
      <Panel title="Conversation">
        <TicketConversation ticketId={ticket.id} status={ticket.status} messages={ticket.messages} side="outlet" />
      </Panel>
    </>
  );
}
