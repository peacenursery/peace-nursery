export const dynamic = "force-dynamic";

import { getReturnRequests } from "@/lib/actions/returns";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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

function typeBadgeColor(type: string) {
  const colors: Record<string, string> = {
    RETURN: "bg-orange-100 text-orange-800",
    REPLACEMENT: "bg-blue-100 text-blue-800",
    REFUND: "bg-purple-100 text-purple-800",
  };
  return colors[type] ?? "bg-gray-100 text-gray-800";
}

function statusBadgeColor(status: string) {
  const colors: Record<string, string> = {
    PENDING: "bg-yellow-100 text-yellow-800",
    APPROVED: "bg-green-100 text-green-800",
    REJECTED: "bg-red-100 text-red-800",
    COMPLETED: "bg-emerald-100 text-emerald-800",
  };
  return colors[status] ?? "bg-gray-100 text-gray-800";
}

export default async function ReturnsPage(
  props: PageProps<"/admin/returns">
) {
  const searchParams = await props.searchParams;
  const page = Number(searchParams?.page ?? 1);
  const status = (searchParams?.status as string) ?? undefined;

  const result = await getReturnRequests({ page, status });

  return (
    <div className="space-y-6">
      <h2 className="font-display text-2xl font-semibold">Returns & Refunds</h2>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Return Requests</CardTitle>
        </CardHeader>
        <CardContent>
          {result.data.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No return requests found
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order #</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.data.map((req) => (
                  <TableRow key={req.id}>
                    <TableCell className="font-mono text-sm">
                      {req.order?.orderNumber ?? "—"}
                    </TableCell>
                    <TableCell className="text-sm">
                      {req.order?.user?.name ?? "—"}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="secondary"
                        className={typeBadgeColor(req.type)}
                      >
                        {req.type}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-50 text-sm text-muted-foreground">
                      <span className="block truncate">{req.reason}</span>
                      {/* The evidence is the whole point of a damage claim —
                          an agent should not have to open another screen. */}
                      {req.images.length > 0 && (
                        <div className="mt-1.5">
                          <PrivateImageGallery
                            keys={req.images}
                            alt="Return evidence"
                            size={56}
                          />
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="secondary"
                        className={statusBadgeColor(req.status)}
                      >
                        {req.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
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
          )}
        </CardContent>
      </Card>
    </div>
  );
}
