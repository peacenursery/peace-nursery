export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { getTicket, getAssignableStaff } from "@/lib/actions/support";
import { Button } from "@/components/ui/button";
import { TicketConversation } from "@/components/admin/ticket-conversation";
import { TicketAssign } from "@/components/admin/ticket-assign";
import { PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/admin/status-pill";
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
      <Button variant="ghost" size="sm" asChild className="-ml-2 w-fit">
        <Link href="/admin/support">
          <ChevronLeft data-icon="inline-start" />
          All tickets
        </Link>
      </Button>

      <PageHeader
        title={ticket.subject}
        description={[
          ticket.outlet ? `${ticket.outlet.name} (outlet)` : null,
          ticket.user.name ?? ticket.user.email,
          ticket.order?.orderNumber,
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <StatusPill
            status={ticket.status}
            label={
              ticket.status === "WAITING_CUSTOMER"
                ? "Waiting on customer"
                : ticket.status === "ASSIGNED"
                  ? "Assigned"
                  : undefined
            }
            tone={
              ticket.status === "WAITING_CUSTOMER"
                ? "info"
                : ticket.status === "ASSIGNED"
                  ? "progress"
                  : undefined
            }
          />
        }
      />

      {/* `assignTicket` had no caller anywhere, so a queue shared across
          twelve staff roles could not record who was dealing with what. */}
      <Panel title="Ownership">
        <TicketAssign
          ticketId={ticket.id}
          assignedTo={ticket.assignedTo}
          staff={staff}
        />
      </Panel>

      <Panel title="Conversation">
        <TicketConversation
          ticketId={ticket.id}
          status={ticket.status}
          messages={ticket.messages}
          otherLabel={ticket.outlet ? ticket.outlet.name : "Customer"}
        />
      </Panel>
    </>
  );
}
