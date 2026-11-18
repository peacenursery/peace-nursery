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
import { StatusPill } from "@/components/shared/status-pill";
import {
  AdminPagination,
  FilterTabs,
} from "@/components/admin/admin-pagination";

const RESOURCE_TYPES = [
  "product",
  "order",
  "category",
  "user",
  "coupon",
  "rule",
  "content",
  "return",
  "review",
] as const;

export default async function AuditPage(props: PageProps<"/admin/audit">) {
  const searchParams = (await props.searchParams) ?? {};
  const page = Number(searchParams?.page ?? 1);
  const resource = (searchParams?.resource as string) ?? undefined;

  const result = await getAuditLogs({ page, resource });

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Order status changes and delivery assignments are recorded. Catalogue, pricing, refund and user-suspension actions are not yet."
      />

      <Panel bodyClassName="p-0">
        <div className="border-b border-border px-5 py-4">
          {/* This was a bare <select> and a hand-styled <button> with no
              label, and submitting it dropped the page you were on. */}
          <FilterTabs
            param="resource"
            label="Filter by resource"
            options={RESOURCE_TYPES.map((r) => ({
              value: r,
              label: r.charAt(0).toUpperCase() + r.slice(1),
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
              resource
                ? "No entries for that resource yet."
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
                        {log.createdAt.toLocaleString("en-IN", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </TableCell>
                      <TableCell className="text-sm">{log.actor}</TableCell>
                      <TableCell>
                        <StatusPill status={log.action} />
                      </TableCell>
                      <TableCell className="text-sm capitalize">
                        {log.resource}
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
