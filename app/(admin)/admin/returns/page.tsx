export const dynamic = "force-dynamic";

import { getReturnRequests } from "@/lib/actions/returns";
import { linesValuePaise } from "@/lib/refunds";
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
import { StatusPill } from "@/components/shared/status-pill";
import {
  AdminPagination,
  FilterTabs,
} from "@/components/admin/admin-pagination";
import { formatDate } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { TextLink } from "@/components/admin/detail-blocks";

/**
 * Request type is a category, not a state, so it renders as a neutral pill
 * rather than borrowing a semantic colour. The three had orange, blue and
 * purple from Tailwind's defaults, none of which meant anything.
 */
const TYPE_LABELS: Record<string, string> = {
  RETURN: "Return",
  REPLACEMENT: "Wants a replacement",
  REFUND: "Wants a refund",
};

const RESOLUTION_LABELS: Record<string, string> = {
  REPLACE: "Replacement sent",
  REFUND: "Refunded",
  PARTIAL: "Part refunded",
  REJECT: "Rejected",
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

  // getReturnRequests checks the permission, so the counts run after it.
  const result = await getReturnRequests({ page, status });
  const countOf = new Map(
    (await prisma.returnRequest.groupBy({ by: ["status"], _count: true })).map((c) => [c.status as string, c._count])
  );

  return (
    <>
      <PageHeader
        title="Complaints"
        description="Problems reported with a delivered parcel, inside the return window. The outlet sees them too. Outlet at fault counts against its quality score; a partner is charged back."
      />

      <Panel bodyClassName="p-0">
        <div className="border-b border-border px-5 py-4">
          <FilterTabs
            param="status"
            label="Filter by status"
            options={STATUS_FILTERS.map((f) => ({ ...f, count: countOf.get(f.value) ?? 0 }))}
            active={status}
            pathname="/admin/returns"
            searchParams={searchParams}
          />
        </div>

        {result.data.length === 0 ? (
          <EmptyRow
            message={status ? "Nothing in that state" : "No complaints"}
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
                    <TableHead className="hidden md:table-cell">Customer</TableHead>
                    <TableHead className="hidden md:table-cell">Type</TableHead>
                    <TableHead>Reason and evidence</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden md:table-cell">Raised</TableHead>
                    <TableHead>Decision</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.data.map((req) => (
                    <TableRow key={req.id}>
                      <TableCell className="text-sm whitespace-nowrap">
                        {req.order ? (
                          <TextLink href={`/admin/orders/${req.orderId}`} mono peek={{ kind: "order", id: req.orderId }}>
                            {req.order.orderNumber}
                          </TextLink>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="hidden text-sm md:table-cell">
                        {req.order?.user ? (
                          <TextLink href={`/admin/customers/${req.order.user.id}`} peek={{ kind: "customer", id: req.order.user.id }}>{req.order.user.name ?? req.order.user.email ?? "Customer"}</TextLink>
                        ) : (
                          "—"
                        )}
                        {req.delivery?.outlet && (
                          <span className="block text-xs text-muted-foreground">
                            from <TextLink href={`/admin/outlets/${req.delivery.outlet.id}`} peek={{ kind: "outlet", id: req.delivery.outlet.id }}>{req.delivery.outlet.name}</TextLink>
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <StatusPill
                          status={req.type}
                          tone="neutral"
                          label={TYPE_LABELS[req.type] ?? req.type}
                        />
                      </TableCell>
                      <TableCell className="max-w-64 text-sm text-muted-foreground">
                        <span className="block truncate">{req.reason}</span>
                        {req.itemIds.length > 0 && (
                          <span className="block text-xs">
                            {req.order.items
                              .filter((i) => req.itemIds.includes(i.id))
                              .map((i) => `${i.quantity} × ${i.name}`)
                              .join(", ")}
                          </span>
                        )}
                        {req.description && <span className="block text-xs">{req.description}</span>}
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
                        {req.resolution && (
                          <span className="mt-1 block text-xs text-muted-foreground">
                            {RESOLUTION_LABELS[req.resolution]}
                            {req.refundAmount && ` ₹${Number(req.refundAmount).toLocaleString("en-IN")}`}
                            {req.outletAtFault && " · outlet at fault"}
                            {req.recoveredAmount && ` · ₹${Number(req.recoveredAmount).toLocaleString("en-IN")} charged back`}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="hidden text-sm whitespace-nowrap text-muted-foreground md:table-cell">
                        {formatDate(req.createdAt)}
                      </TableCell>
                      <TableCell>
                        <ReturnActions
                          requestId={req.id}
                          currentStatus={req.status}
                          valueRupees={linesValuePaise(req.order, req.order.items, req.itemIds) / 100}
                          partner={req.delivery?.outlet?.type === "PARTNER"}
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
