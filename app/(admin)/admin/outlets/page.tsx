export const dynamic = "force-dynamic";

import Link from "next/link";
import { getOutlets } from "@/lib/actions/inventory";
import { qualityScore } from "@/lib/quality";
import { requirePermissionOrRedirect } from "@/lib/auth-guard";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/admin/status-pill";
import { OutletFormDialog } from "@/components/admin/outlet-form-dialog";

export default async function OutletsPage() {
  await requirePermissionOrRedirect("outlet", "read");
  const outlets = await getOutlets();
  const quality = new Map(await Promise.all(outlets.map(async (o) => [o.id, await qualityScore(o.id)] as const)));

  return (
    <>
      <PageHeader
        title="Outlets"
        description="Every nursery that holds stock and delivers: Peace Nursery's own and partners."
        actions={<OutletFormDialog />}
      />

      <Panel bodyClassName="p-0">
        {outlets.length === 0 ? (
          <EmptyRow message="No outlets yet" hint="Add Peace Nursery's own nursery first." />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Outlet</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>City</TableHead>
                  <TableHead>Delivers</TableHead>
                  <TableHead className="text-right">Stock lines</TableHead>
                  <TableHead className="text-right">Own products</TableHead>
                  <TableHead className="text-right">Quality, 60 days</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {outlets.map((outlet) => (
                  <TableRow key={outlet.id}>
                    <TableCell className="font-medium">
                      <Link href={`/admin/outlets/${outlet.id}`} className="hover:underline">
                        {outlet.name}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <StatusPill
                        status={outlet.type}
                        tone={outlet.type === "OWN" ? "progress" : "neutral"}
                        label={outlet.type === "OWN" ? "Own" : "Partner"}
                      />
                    </TableCell>
                    <TableCell>
                      <StatusPill status={outlet.status} />
                    </TableCell>
                    <TableCell>{outlet.city}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {outlet._count.serviceAreas}{" "}
                      {outlet._count.serviceAreas === 1 ? "area" : "areas"}
                      {outlet.courierEnabled && " · courier"}
                    </TableCell>
                    <TableCell className="text-right">{outlet._count.inventory}</TableCell>
                    <TableCell className="text-right">{outlet._count.products}</TableCell>
                    <TableCell className="text-right text-sm">
                      {(() => {
                        const q = quality.get(outlet.id)!;
                        return q.score === null ? (
                          <span className="text-muted-foreground">{q.delivered} delivered</span>
                        ) : (
                          <span title={`${q.upheld} upheld of ${q.delivered}`}>{Math.round(q.score * 100)}%</span>
                        );
                      })()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Panel>
    </>
  );
}
