export const dynamic = "force-dynamic";

import { notFound, redirect } from "next/navigation";
import { getTicket, getAssignableStaff } from "@/lib/actions/support";
import { TicketConversation } from "@/components/admin/ticket-conversation";
import { TicketAssign } from "@/components/admin/ticket-assign";
import { PageHeader, Panel } from "@/components/admin/page-header";
import { SUPPORT_CHAT_ENABLED } from "@/lib/constants";

export default async function TicketPage(props: PageProps<"/admin/support/[id]">) {
  if (!SUPPORT_CHAT_ENABLED) redirect("/admin");

  const { id } = await props.params;

  // getTicket allows staff to read any ticket and scopes customers to their
  // own — the authorisation lives in the action, not here.
  const [ticket, staff] = await Promise.all([
    getTicket(id),
    getAssignableStaff(),
  ]);
  if (!ticket) notFound();

  return (
    <>
      <PageHeader
        title={ticket.subject}
        back={{ href: "/admin/support", label: "Support" }}
        description={[
          ticket.outlet ? `${ticket.outlet.name} (outlet)` : null,
          ticket.user.name ?? ticket.user.email,
          ticket.order?.orderNumber,
        ]
          .filter(Boolean)
          .join(" · ")}
      />

      <Panel
        title="Conversation"
        bodyClassName="p-0"
        actions={
          <TicketAssign
            ticketId={ticket.id}
            assignedTo={ticket.assignedTo}
            staff={staff}
          />
        }
      >
        <TicketConversation
          className="rounded-none border-0"
          ticketId={ticket.id}
          status={ticket.status}
          messages={ticket.messages}
          otherLabel={ticket.outlet ? ticket.outlet.name : "Customer"}
        />
      </Panel>
    </>
  );
}
