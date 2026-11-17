export const dynamic = "force-dynamic";

import Link from "next/link";
import { requireOutletPage } from "@/lib/outlet-guard";
import { getOutletTickets } from "@/lib/actions/support";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/admin/status-pill";
import { NewOutletTicket } from "@/components/outlet/new-outlet-ticket";

const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** The outlet's line to Peace Nursery: payouts, listings, a stuck order, anything. */
export default async function OutletSupportPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  await requireOutletPage(slug);
  const tickets = await getOutletTickets(slug);

  return (
    <>
      <PageHeader title="Support" description="Talk to the Peace Nursery team. Everyone on your team can see these conversations." />

      <Panel title="New conversation" bodyClassName="p-4">
        <NewOutletTicket slug={slug} />
      </Panel>

      <Panel title="Conversations" bodyClassName="p-0">
        {tickets.length === 0 ? (
          <EmptyRow message="No conversations yet" />
        ) : (
          <ul className="divide-y">
            {tickets.map((t) => (
              <li key={t.id}>
                <Link href={`/outlet/${slug}/support/${t.id}`} className="flex items-center justify-between gap-3 p-4 hover:bg-muted/50">
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {t.subject}
                      {t.messages.length > 0 && (
                        <span className="ml-2 rounded-full bg-pn-marigold px-2 py-0.5 text-xs font-semibold text-pn-charcoal">
                          {t.messages.length} new
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t.user.name ?? "Your team"} · {t._count.messages} messages · {date.format(t.updatedAt)}
                    </p>
                  </div>
                  <StatusPill status={t.status} label={t.status === "WAITING_CUSTOMER" ? "Replied" : undefined} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
