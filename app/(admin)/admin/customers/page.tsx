export const dynamic = "force-dynamic";

import { getUsers } from "@/lib/actions/users";
import { evaluateSegmentsForUsers } from "@/lib/segments";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { PageHeader } from "@/components/admin/page-header";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function CustomersPage(
  props: PageProps<"/admin/customers">
) {
  const searchParams = await props.searchParams;
  const page = Number(searchParams?.page ?? 1);
  const search = (searchParams?.search as string) ?? undefined;

  const result = await getUsers({ page, search });

  // Batched deliberately: one pair of grouped queries for the whole page
  // rather than two per row. Surfaced here so an admin writing a
  // segment-targeted rule can see who it will actually reach.
  const segmentsByUser = await evaluateSegmentsForUsers(
    result.data.map((u) => u.id)
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Customers" />

      <Card>
        <CardHeader>
          <form action="/admin/customers" method="GET">
            <Input
              name="search"
              placeholder="Search customers…"
              defaultValue={search}
              className="max-w-sm"
            />
          </form>
        </CardHeader>
        <CardContent>
          {result.data.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No customers found
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Customer</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Orders</TableHead>
                  <TableHead>Segments</TableHead>
                  <TableHead>Joined</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.data.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar className="size-8">
                          {user.image && <AvatarImage src={user.image} />}
                          <AvatarFallback className="text-xs">
                            {user.name?.charAt(0)?.toUpperCase() ?? "U"}
                          </AvatarFallback>
                        </Avatar>
                        <span className="font-medium">
                          {user.name ?? "Unknown"}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">{user.email}</TableCell>
                    <TableCell className="text-sm">
                      {user.phone ?? "—"}
                    </TableCell>
                    <TableCell>{user._count.orders}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {(segmentsByUser.get(user.id) ?? []).map((segment) => (
                          <Badge
                            key={segment}
                            variant="secondary"
                            className="text-xs font-normal"
                          >
                            {segment.replace(/_/g, " ").toLowerCase()}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {user.createdAt.toLocaleDateString("en-IN")}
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
