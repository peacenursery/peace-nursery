import { MessagesSquare } from "lucide-react";
import { getSupportQueue } from "@/lib/actions/support";
import { prisma } from "@/lib/prisma";
import { AdminPagination, FilterTabs } from "@/components/admin/admin-pagination";
import { EmptyRow, PageHeader } from "@/components/admin/page-header";
import { SearchInput } from "@/components/admin/search-input";
import { timeAgo } from "@/components/admin/detail-blocks";
import { SupportList } from "@/components/shared/support-list";
import { SUPPORT_VIEWS, supportKind, type SupportKind, type SupportView } from "@/lib/support";
import { safeEnum } from "@/lib/validation";
import { cn } from "@/lib/utils";

type Search = Record<string, string | string[] | undefined>;
const PATH = "/admin/support";

/**
 * The support desk: conversations on the left, the open one on the right, so
 * an agent works down the list without going back and forth. On a phone it's
 * one at a time.
 */
export async function SupportDesk({ searchParams, openId, children }: { searchParams: Search; openId?: string; children?: React.ReactNode }) {
  // "reply" is the work to do, so it's where the desk opens.
  const view = safeEnum(searchParams.view, ["reply", "waiting", "sorted", "all"] as const, "reply");
  const who = safeEnum(searchParams.who, ["mine", "unassigned", ""] as const, "");
  const from = safeEnum(searchParams.from, ["customer", "shop", "rider", ""] as const, "");
  const search = typeof searchParams.search === "string" ? searchParams.search : "";
  const [queue, groups] = await Promise.all([
    getSupportQueue(undefined, {
      search,
      page: searchParams.page,
      mine: who === "mine",
      unassigned: who === "unassigned",
      ...(view === "all" ? {} : { view: view as SupportView }),
      ...(from ? { from: from as SupportKind } : {}),
    }),
    prisma.supportTicket.groupBy({ by: ["status"], _count: true }),
  ]);
  const count = (v: SupportView) => groups.filter((g) => (SUPPORT_VIEWS[v] as readonly string[]).includes(g.status)).reduce((n, g) => n + g._count, 0);

  const query = new URLSearchParams();
  for (const key of ["view", "who", "from", "search", "page"]) {
    const value = searchParams[key];
    if (typeof value === "string" && value) query.set(key, value);
  }
  const suffix = query.size ? `?${query}` : "";
  const tabs = { pathname: PATH, searchParams };
  const filtered = !!(search || who || from);

  return (
    <>
      <PageHeader
        title="Support"
        description="Customers, shops and delivery people who need help. Your replies reach them straight away."
        className={cn(openId && "max-lg:hidden")}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:h-[calc(100dvh-14rem)] lg:min-h-[34rem] lg:grid-cols-[22rem_minmax(0,1fr)]">
        <section aria-label="Conversations" className={cn("flex min-h-0 flex-col overflow-hidden rounded-3xl bg-pn-ivory", openId && "max-lg:hidden")}>
          <div className="space-y-3 border-b border-pn-neutral-200 p-4">
            <SearchInput placeholder="Name, order or subject…" label="Search conversations" />
            <FilterTabs
              param="view"
              label="Whose turn it is"
              allLabel={`Needs a reply ${count("reply")}`}
              options={[
                { value: "waiting", label: "Waiting on them", count: count("waiting") },
                { value: "sorted", label: "Sorted", count: count("sorted") },
              ]}
              active={view === "reply" ? "" : view}
              {...tabs}
            />
            <details className="group text-sm" open={!!(who || from)}>
              <summary className="inline-flex min-h-9 cursor-pointer items-center font-semibold text-pn-green-700 underline-offset-4 hover:underline">More filters</summary>
              <div className="space-y-2 pt-2">
                <FilterTabs param="from" label="Who asked" allLabel="Everyone" options={[{ value: "customer", label: "Customers" }, { value: "shop", label: "Shops" }, { value: "rider", label: "Delivery" }]} active={from} {...tabs} />
                <FilterTabs param="who" label="Who has it" allLabel="Anyone's" options={[{ value: "mine", label: "Mine" }, { value: "unassigned", label: "Nobody's yet" }]} active={who} {...tabs} />
              </div>
            </details>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {queue.rows.length === 0 ? (
              <EmptyRow
                message={filtered ? "Nothing matches that" : view === "reply" ? "All answered" : "Nothing here"}
                hint={filtered ? "Clear the search or the filters to see the rest." : view === "reply" ? "New questions land here." : undefined}
              />
            ) : (
              <SupportList
                side="staff"
                current={openId}
                href={(id) => `${PATH}/${id}${suffix}`}
                rows={queue.rows.map((t) => ({
                  id: t.id,
                  subject: t.subject,
                  status: t.status,
                  kind: supportKind(t),
                  aboutOrder: !!t.orderId,
                  who: t.outlet?.name ?? t.user.name ?? t.user.email ?? "Customer",
                  last: t.messages[0] && { body: t.messages[0].body, mine: t.messages[0].isStaff },
                  when: timeAgo(t.updatedAt),
                  unread: t._count.messages,
                }))}
              />
            )}
          </div>
          <AdminPagination page={queue.page} totalPages={queue.totalPages} total={queue.total} noun={["conversation", "conversations"]} {...tabs} />
        </section>
        {children ?? (
          <div className="hidden place-content-center justify-items-center gap-3 rounded-3xl bg-pn-ivory text-center lg:grid">
            <span aria-hidden className="grid size-14 place-items-center rounded-2xl bg-pn-sage-100 text-pn-green-700">
              <MessagesSquare className="size-6" />
            </span>
            <p className="font-semibold">Pick a conversation</p>
            <p className="text-sm text-pn-neutral-650">It opens here, and the list stays beside it.</p>
          </div>
        )}
      </div>
    </>
  );
}
