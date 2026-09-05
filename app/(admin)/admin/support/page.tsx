export const dynamic = "force-dynamic";

import Link from "next/link";
import { MessageCircle, Inbox } from "lucide-react";
import { getSupportQueue } from "@/lib/actions/support";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/admin/page-header";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const STATUS_FILTERS = [
  { label: "Active", value: undefined },
  { label: "Open", value: "OPEN" },
  { label: "In progress", value: "IN_PROGRESS" },
  { label: "Waiting on customer", value: "WAITING_CUSTOMER" },
  { label: "Resolved", value: "RESOLVED" },
  { label: "Closed", value: "CLOSED" },
];

export default async function SupportPage(props: PageProps<"/admin/support">) {
  const searchParams = await props.searchParams;
  const status = (searchParams?.status as string) ?? undefined;

  const tickets = await getSupportQueue(status);

  return (
    <div className="space-y-6">
      <PageHeader title="Support" />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap gap-2">
            {STATUS_FILTERS.map((filter) => {
              const isActive = status === filter.value;
              return (
                <Button
                  key={filter.label}
                  variant={isActive ? "default" : "outline"}
                  size="sm"
                  asChild
                >
                  <Link
                    href={
                      filter.value
                        ? `/admin/support?status=${filter.value}`
                        : "/admin/support"
                    }
                  >
                    {filter.label}
                  </Link>
                </Button>
              );
            })}
          </div>
        </CardHeader>

        <CardContent>
          {tickets.length === 0 ? (
            <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Inbox className="size-4" aria-hidden />
              Nothing in this queue
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Subject</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Order</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Messages</TableHead>
                  <TableHead>Updated</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {tickets.map((ticket) => {
                  const unread = ticket.messages.length;
                  return (
                    <TableRow key={ticket.id}>
                      <TableCell className="font-medium">
                        {ticket.subject}
                        {unread > 0 && (
                          <Badge variant="default" className="ml-2 gap-1">
                            <MessageCircle className="size-3" aria-hidden />
                            {unread} new
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-sm">
                        {ticket.user.name ?? ticket.user.email}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {ticket.order?.orderNumber ?? "—"}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">
                          {ticket.status.replace(/_/g, " ").toLowerCase()}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {ticket._count.messages}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {ticket.updatedAt.toLocaleString("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </TableCell>
                      <TableCell>
                        <Button variant="outline" size="sm" asChild>
                          <Link href={`/admin/support/${ticket.id}`}>Open</Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
