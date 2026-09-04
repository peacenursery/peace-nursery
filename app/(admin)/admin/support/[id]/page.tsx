export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { getTicket } from "@/lib/actions/support";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TicketConversation } from "@/components/admin/ticket-conversation";

export default async function TicketPage(props: PageProps<"/admin/support/[id]">) {
  const { id } = await props.params;

  // getTicket allows staff to read any ticket and scopes customers to their
  // own — the authorisation lives in the action, not here.
  const ticket = await getTicket(id);
  if (!ticket) notFound();

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/admin/support">
            <ChevronLeft data-icon="inline-start" />
            Support
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">{ticket.subject}</CardTitle>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{ticket.user.name ?? ticket.user.email}</span>
            {ticket.order && (
              <>
                <span aria-hidden>·</span>
                <span className="font-mono text-xs">
                  {ticket.order.orderNumber}
                </span>
              </>
            )}
            <Badge variant="secondary">
              {ticket.status.replace(/_/g, " ").toLowerCase()}
            </Badge>
          </div>
        </CardHeader>

        <CardContent>
          <TicketConversation
            ticketId={ticket.id}
            status={ticket.status}
            messages={ticket.messages}
          />
        </CardContent>
      </Card>
    </div>
  );
}
