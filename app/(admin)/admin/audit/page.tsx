export const dynamic = "force-dynamic";

import { getAuditLogs } from "@/lib/actions/audit";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { SearchInput } from "@/components/admin/search-input";
import { prisma } from "@/lib/prisma";
import { StatusPill } from "@/components/shared/status-pill";
import {
  AdminPagination,
  FilterTabs,
} from "@/components/admin/admin-pagination";

/** "commerce_rule" → "Commerce rule". */
const resourceLabel = (r: string) => {
  const words = r.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const when = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

export default async function AuditPage(props: PageProps<"/admin/audit">) {
  const searchParams = (await props.searchParams) ?? {};
  const page = Number(searchParams?.page ?? 1);
  const resource = (searchParams?.resource as string) ?? undefined;

  const actor = typeof searchParams?.search === "string" ? searchParams.search : undefined;

  // getAuditLogs checks the permission, so the counts run after it.
  const result = await getAuditLogs({ page, resource, actor });
  // The chips are the resources actually logged: the old fixed list had no
  // Delivery, which is most of the log, and several that never appear.
  const resources = await prisma.auditLog.groupBy({
    by: ["resource"],
    _count: true,
    orderBy: { _count: { resource: "desc" } },
  });

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Order status changes and delivery assignments are recorded. Catalogue, pricing, refund and user-suspension actions are not yet."
      />

      <Panel bodyClassName="p-0">
        <div className="space-y-3 border-b border-border px-5 py-4">
          <SearchInput placeholder="Who (email)…" label="Search by who did it" />
          {/* This was a bare <select> and a hand-styled <button> with no
              label, and submitting it dropped the page you were on. */}
          <FilterTabs
            param="resource"
            label="Filter by resource"
            options={resources.map((r) => ({
              value: r.resource,
              label: resourceLabel(r.resource),
              count: r._count,
            }))}
            active={resource}
            pathname="/admin/audit"
            searchParams={searchParams}
          />
        </div>

        {result.data.length === 0 ? (
          <EmptyRow
            message="Nothing logged"
            hint={
              resource || actor
                ? "Nothing matches that. Clear the filters to see everything."
                : "Entries appear when an order status changes or a delivery is assigned."
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>When</TableHead>
                    <TableHead>Who</TableHead>
                    <TableHead>Did what</TableHead>
                    <TableHead>To</TableHead>
                    <TableHead className="hidden md:table-cell">Record</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.data.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
                        {when.format(log.createdAt)}
                      </TableCell>
                      <TableCell className="max-w-56 truncate text-sm" title={log.actor}>{log.actor}</TableCell>
                      <TableCell>
                        <StatusPill status={log.action} />
                      </TableCell>
                      <TableCell className="text-sm">
                        {resourceLabel(log.resource)}
                      </TableCell>
                      <TableCell className="hidden font-mono text-xs text-muted-foreground md:table-cell">
                        {log.resourceId}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <AdminPagination
              page={result.page}
              totalPages={result.totalPages}
              total={result.total}
              pathname="/admin/audit"
              searchParams={searchParams}
            />
          </>
        )}
      </Panel>
    </>
  );
}
