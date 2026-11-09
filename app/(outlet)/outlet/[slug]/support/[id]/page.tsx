export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireOutletPage } from "@/lib/outlet-guard";
import { getOutletTicket } from "@/lib/actions/support";
import { Button } from "@/components/ui/button";
import { PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/admin/status-pill";
import { TicketConversation } from "@/components/admin/ticket-conversation";

export default async function OutletTicketPage(props: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await props.params;
  await requireOutletPage(slug);
  const ticket = await getOutletTicket(slug, id);
  if (!ticket) notFound();

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="-ml-2 w-fit">
        <Link href={`/outlet/${slug}/support`}>
          <ChevronLeft data-icon="inline-start" />
          All conversations
        </Link>
      </Button>
      <PageHeader
        title={ticket.subject}
        description={`Started by ${ticket.user.name ?? "your team"}`}
        actions={<StatusPill status={ticket.status} label={ticket.status === "WAITING_CUSTOMER" ? "Replied" : undefined} />}
      />
      <Panel title="Conversation">
        <TicketConversation ticketId={ticket.id} status={ticket.status} messages={ticket.messages} side="outlet" />
      </Panel>
    </>
  );
}
