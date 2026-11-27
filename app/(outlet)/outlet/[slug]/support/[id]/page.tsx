export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireOutletPage } from "@/lib/outlet-guard";
import { getOutletTicket } from "@/lib/actions/support";
import { PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { Facts, dateTime } from "@/components/admin/detail-blocks";
import { TicketConversation } from "@/components/admin/ticket-conversation";

const STATUS_HINT: Record<string, string> = {
  OPEN: "Waiting for the Peace Nursery team to pick it up.",
  ASSIGNED: "Someone at Peace Nursery has it.",
  IN_PROGRESS: "Peace Nursery is working on it.",
  WAITING_CUSTOMER: "Peace Nursery replied. Over to you.",
  RESOLVED: "Marked sorted. Reply if it isn't.",
  CLOSED: "Closed. Start a new conversation if you need more help.",
};

export default async function OutletTicketPage(props: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await props.params;
  const access = await requireOutletPage(slug);
  // Staff read it in the admin's support desk.
  if (access.viewer) redirect(`/admin/support/${id}`);
  // Checks the ticket is this outlet's before anything else is read.
  const ticket = await getOutletTicket(slug, id);
  if (!ticket) notFound();
  const order = (
    await prisma.supportTicket.findUnique({ where: { id: ticket.id }, select: { order: { select: { orderNumber: true } } } })
  )?.order;

  const statusLabel = ticket.status === "WAITING_CUSTOMER" ? "Replied" : undefined;
  const last = ticket.messages.at(-1);
  const orderLink = order && (
    <Link
      href={`/outlet/${slug}/orders?search=${encodeURIComponent(order.orderNumber)}`}
      className="font-mono font-medium text-pn-green-700 underline-offset-4 hover:underline"
    >
      {order.orderNumber}
    </Link>
  );

  return (
    <>
      <PageHeader
        title={ticket.subject}
        back={{ href: `/outlet/${slug}/support`, label: "All conversations" }}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <StatusPill status={ticket.status} label={statusLabel} />
            {orderLink && <span>About order {orderLink}</span>}
            <span>
              Started by {ticket.user.name ?? "your team"} · {dateTime(ticket.createdAt)}
            </span>
          </span>
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Panel bodyClassName="p-0">
          <TicketConversation
            ticketId={ticket.id}
            status={ticket.status}
            messages={ticket.messages}
            side="outlet"
            className="rounded-none border-0"
          />
        </Panel>
        <Panel title="Details" className="lg:sticky lg:top-24">
          <Facts
            items={[
              ["Status", <StatusPill key="s" status={ticket.status} label={statusLabel} />],
              ["Order", orderLink || "None"],
              ["Started by", ticket.user.name ?? "Your team"],
              ["Started", dateTime(ticket.createdAt)],
              ["Last message", last ? `${dateTime(last.createdAt)}, ${last.isStaff ? "Peace Nursery" : "your team"}` : null],
              ["Messages", ticket.messages.length],
            ]}
          />
          {STATUS_HINT[ticket.status] && (
            <p className="mt-4 border-t border-pn-neutral-200 pt-4 text-[0.8125rem] text-pn-neutral-650">
              {STATUS_HINT[ticket.status]}
            </p>
          )}
        </Panel>
      </div>
    </>
  );
}
