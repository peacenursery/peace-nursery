export const dynamic = "force-dynamic";

import { getReturnRequests } from "@/lib/actions/returns";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ReturnActions } from "@/components/admin/return-actions";
import { PrivateImageGallery } from "@/components/customer/private-image-gallery";
import { PageHeader, Panel, EmptyRow } from "@/components/admin/page-header";
import { StatusPill } from "@/components/admin/status-pill";
import {
  AdminPagination,
  FilterTabs,
} from "@/components/admin/admin-pagination";

/**
 * Request type is a category, not a state, so it renders as a neutral pill
 * rather than borrowing a semantic colour. The three had orange, blue and
 * purple from Tailwind's defaults, none of which meant anything.
 */
const TYPE_LABELS: Record<string, string> = {
  RETURN: "Return",
  REPLACEMENT: "Replacement",
  REFUND: "Refund",
};

const STATUS_FILTERS = [
  { value: "PENDING", label: "Pending" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
  { value: "COMPLETED", label: "Completed" },
];

export default async function ReturnsPage(props: PageProps<"/admin/returns">) {
  const searchParams = (await props.searchParams) ?? {};
  const page = Number(searchParams?.page ?? 1);
  const status = (searchParams?.status as string) ?? undefined;

  const result = await getReturnRequests({ page, status });

  return (
    <>
      <PageHeader
        title="Returns and refunds"
        description="Photographs come from the customer's own upload and are signed for viewing here."
      />

      <Panel bodyClassName="p-0">
        <div className="border-b border-border p-4">
          <FilterTabs
            param="status"
            label="Filter by status"
            options={STATUS_FILTERS}
            active={status}
            pathname="/admin/returns"
            searchParams={searchParams}
          />
        </div>

        {result.data.length === 0 ? (
          <EmptyRow
            message="Nothing to deal with"
            hint={
              status
                ? "No requests in that state. Clear the filter to see the rest."
                : "Return and replacement requests land here when a customer raises one from a delivered order."
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Order</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Reason and evidence</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Raised</TableHead>
                    <TableHead>Decision</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.data.map((req) => (
                    <TableRow key={req.id}>
                      <TableCell className="font-mono text-sm whitespace-nowrap">
                        {req.order?.orderNumber ?? "—"}
                      </TableCell>
                      <TableCell className="text-sm">
                        {req.order?.user?.name ?? "—"}
                      </TableCell>
                      <TableCell>
                        <StatusPill
                          status={req.type}
                          tone="neutral"
                          label={TYPE_LABELS[req.type] ?? req.type}
                        />
                      </TableCell>
                      <TableCell className="max-w-64 text-sm text-muted-foreground">
                        <span className="block truncate">{req.reason}</span>
                        {/* The evidence is the whole point of a damage claim —
                            an agent should not have to open another screen. */}
                        {req.images.length > 0 && (
                          <div className="mt-2">
                            <PrivateImageGallery
                              keys={req.images}
                              alt="Return evidence"
                              size={56}
                            />
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <StatusPill status={req.status} />
                      </TableCell>
                      <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
                        {req.createdAt.toLocaleDateString("en-IN")}
                      </TableCell>
                      <TableCell>
                        <ReturnActions
                          requestId={req.id}
                          currentStatus={req.status}
                        />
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
              pathname="/admin/returns"
              searchParams={searchParams}
            />
          </>
        )}
      </Panel>
    </>
  );
}
