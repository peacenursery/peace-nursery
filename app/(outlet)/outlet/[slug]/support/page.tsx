export const dynamic = "force-dynamic";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requireOutletPage } from "@/lib/outlet-guard";
import { getOutletTickets } from "@/lib/actions/support";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { NewOutletTicket } from "@/components/outlet/new-outlet-ticket";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { prisma } from "@/lib/prisma";
import { pageSlice } from "@/lib/validation";

const date = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** The outlet's line to Peace Nursery: payouts, listings, a stuck order, anything. */
export default async function OutletSupportPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const search = (await props.searchParams) ?? {};
  const access = await requireOutletPage(slug);
  const at = pageSlice(search.page, 20);
  const [tickets, total] = await Promise.all([
    getOutletTickets(slug, { skip: at.skip, take: at.take }),
    prisma.supportTicket.count({ where: { outletId: access.outlet.id } }),
  ]);

  return (
    <>
      <PageHeader title="Support" description="Talk to the Peace Nursery team. Everyone on your team can see these conversations." />

      <Panel title="New conversation">
        <NewOutletTicket slug={slug} />
      </Panel>

      <Panel title="Conversations" bodyClassName="p-0">
        {tickets.length === 0 ? (
          <EmptyRow message="No conversations yet" hint="Start one above: a payout, a listing, an order, anything." />
        ) : (
          <ul className="divide-y">
            {tickets.map((t) => (
              <li key={t.id}>
                <Link
                  href={`/outlet/${slug}/support/${t.id}`}
                  className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-muted/50"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="truncate font-medium">{t.subject}</p>
                    <p className="text-sm text-muted-foreground">
                      {t.user.name ?? "Your team"} · {t._count.messages} messages · {date.format(t.updatedAt)}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <StatusPill status={t.status} label={t.status === "WAITING_CUSTOMER" ? "Replied" : undefined} />
                      {t.messages.length > 0 && (
                        <StatusPill status="UNREAD" tone="info" label={`${t.messages.length} new`} />
                      )}
                    </div>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
        <AdminPagination
          page={at.page}
          totalPages={at.pages(total)}
          total={total}
          pathname={`/outlet/${slug}/support`}
          searchParams={search}
          noun={["conversation", "conversations"]}
        />
      </Panel>
    </>
  );
}
