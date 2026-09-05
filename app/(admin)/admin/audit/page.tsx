export const dynamic = "force-dynamic";

import { getAuditLogs } from "@/lib/actions/audit";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ScrollText } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";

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

function actionBadgeColor(action: string) {
  const colors: Record<string, string> = {
    CREATED: "bg-pn-success-tint text-pn-success-ink",
    UPDATED: "bg-pn-info-tint text-pn-info-ink",
    DELETED: "bg-pn-danger-tint text-pn-danger-ink",
    STATUS_CHANGED: "bg-pn-neutral-200 text-pn-neutral-700",
  };
  return colors[action] ?? "bg-pn-neutral-200 text-pn-neutral-700";
}

export default async function AuditPage(
  props: PageProps<"/admin/audit">
) {
  const searchParams = await props.searchParams;
  const page = Number(searchParams?.page ?? 1);
  const resource = (searchParams?.resource as string) ?? undefined;

  const result = await getAuditLogs({ page, resource });

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <ScrollText className="h-6 w-6 text-muted-foreground" />
        <PageHeader title="Audit log" />
      </div>

      <Card>
        <CardHeader>
          <form action="/admin/audit" method="GET" className="flex flex-wrap gap-2">
            <select
              name="resource"
              defaultValue={resource ?? ""}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">All Resources</option>
              {RESOURCE_TYPES.map((r) => (
                <option key={r} value={r}>
                  {r.charAt(0).toUpperCase() + r.slice(1)}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Filter
            </button>
          </form>
        </CardHeader>
        <CardContent>
          {result.data.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No audit logs found
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Resource</TableHead>
                  <TableHead>Resource ID</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.data.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                      {log.createdAt.toLocaleString("en-IN", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </TableCell>
                    <TableCell className="text-sm">{log.actor}</TableCell>
                    <TableCell>
                      <Badge
                        variant="secondary"
                        className={actionBadgeColor(log.action)}
                      >
                        {log.action}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm capitalize">
                      {log.resource}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {log.resourceId}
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
