export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { MessageCircle } from "lucide-react";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { EmptyRow, PageHeader } from "@/components/admin/page-header";
import { timeAgo } from "@/components/admin/detail-blocks";
import { ActionDialog } from "@/components/shared/action-dialog";
import { NewSupportTicket } from "@/components/shared/new-support-ticket";
import { SupportList } from "@/components/shared/support-list";
import { pageSlice } from "@/lib/validation";

export const metadata: Metadata = { title: "Help" };

/** A delivery person's line to Peace Nursery. */
export default async function RiderHelpPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await auth();
  const searchParams = (await props.searchParams) ?? {};
  const at = pageSlice(searchParams.page, 15);
  const where = { userId: session!.user!.id!, fromRider: true };
  const [tickets, total] = await Promise.all([
    prisma.supportTicket.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      skip: at.skip,
      take: at.take,
      select: {
        id: true,
        subject: true,
        status: true,
        orderId: true,
        updatedAt: true,
        messages: { orderBy: { createdAt: "desc" }, take: 1, select: { isStaff: true, body: true } },
        _count: { select: { messages: { where: { isStaff: true, readByUser: false } } } },
      },
    }),
    prisma.supportTicket.count({ where }),
  ]);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader title="Help" description="Stuck at a door, or something wrong with a bag or the cash? Ask Peace Nursery. About one delivery, open it and ask from there." />
      <ActionDialog
        label="Ask for help"
        icon={<MessageCircle data-icon="inline-start" />}
        variant="default"
        size="lg"
        title="Ask Peace Nursery"
        triggerClassName="h-14 w-full rounded-[0.875rem] text-[0.9375rem] font-bold"
      >
        <NewSupportTicket />
      </ActionDialog>
      <section aria-label="Your conversations" className="overflow-hidden rounded-3xl bg-pn-ivory shadow-pn-xs">
        {tickets.length === 0 ? (
          <EmptyRow message="Nothing asked yet" hint="Your questions and our answers stay here." />
        ) : (
          <SupportList
            side="asker"
            href={(id) => `/rider/help/${id}`}
            rows={tickets.map((t) => ({
              id: t.id,
              subject: t.subject,
              status: t.status,
              kind: "rider",
              aboutOrder: !!t.orderId,
              last: t.messages[0] && { body: t.messages[0].body, mine: !t.messages[0].isStaff },
              when: timeAgo(t.updatedAt),
              unread: t._count.messages,
            }))}
          />
        )}
        <AdminPagination page={at.page} totalPages={at.pages(total)} total={total} pathname="/rider/help" searchParams={searchParams} noun={["conversation", "conversations"]} />
      </section>
    </div>
  );
}
