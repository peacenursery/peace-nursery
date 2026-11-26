export const dynamic = "force-dynamic";

import { EntityPeek } from "@/components/shared/entity-peek";
import { getUsers } from "@/lib/actions/users";
import { evaluateSegmentsForUsers } from "@/lib/segments";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { SearchInput } from "@/components/admin/search-input";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { AdminPagination, FilterTabs } from "@/components/admin/admin-pagination";
import { prisma } from "@/lib/prisma";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate } from "@/lib/utils";
import { requirePermissionOrRedirect } from "@/lib/auth-guard";

function segmentLabel(slug: string) {
  if (slug.toUpperCase() === "VIP") return "VIP";
  const words = slug.replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}


export default async function CustomersPage(
  props: PageProps<"/admin/customers">
) {
  // getUsers() calls requirePermission("user","read"), which throws.
  // A throw during render
  // lands in the error boundary, so a staff member missing just this one grant
  // saw "something went wrong" rather than being told they lack access. Checking
  // up front bounces them to /admin instead.
  await requirePermissionOrRedirect("user", "read");

  const searchParams = (await props.searchParams) ?? {};
  const page = Number(searchParams?.page ?? 1);
  const search = (searchParams?.search as string) ?? undefined;

  const kind =
    searchParams?.kind === "shoppers" || searchParams?.kind === "staff" ? searchParams.kind : undefined;

  const [result, staffCount, everyone] = await Promise.all([
    getUsers({ page, search, kind }),
    prisma.user.count({ where: { memberships: { some: {} } } }),
    prisma.user.count(),
  ]);

  // Batched deliberately: one pair of grouped queries for the whole page
  // rather than two per row. Surfaced here so an admin writing a
  // segment-targeted rule can see who it will actually reach.
  const segmentsByUser = await evaluateSegmentsForUsers(
    result.data.map((u) => u.id)
  );

  return (
    <>
      <PageHeader
        title="Customers"
        description="Segments are computed live from order history: exactly what a segment-targeted rule matches."
      />

      <Panel bodyClassName="p-0">
        <div className="space-y-3 border-b border-border px-5 py-4">
          {/* Was a bare form that reloaded on submit and lost the page. */}
          <SearchInput
            placeholder="Name, email or phone…"
            label="Search customers"
          />
          {/* Riders, packers and managers are users too; they swamped the shoppers. */}
          <FilterTabs
            param="kind"
            label="Shoppers or staff"
            options={[
              { value: "shoppers", label: "Shoppers", count: everyone - staffCount },
              { value: "staff", label: "Staff", count: staffCount },
            ]}
            active={kind}
            pathname="/admin/customers"
            searchParams={searchParams}
          />
        </div>

        {result.data.length === 0 ? (
          <EmptyRow
            message={search ? "No customers match that" : "No customers yet"}
            hint={
              search
                ? "Clear the search to see everyone."
                : "Anyone who signs up appears here."
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Customer</TableHead>
                    <TableHead className="hidden md:table-cell">Email</TableHead>
                    <TableHead className="hidden md:table-cell">Phone</TableHead>
                    <TableHead className="text-right">Orders</TableHead>
                    <TableHead className="hidden md:table-cell">Segments / role</TableHead>
                    <TableHead className="hidden md:table-cell">Joined</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.data.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar className="size-8">
                            {user.image && (
                              <AvatarImage src={user.image} alt="" aria-hidden />
                            )}
                            <AvatarFallback className="text-xs">
                              {user.name?.charAt(0)?.toUpperCase() ?? "U"}
                            </AvatarFallback>
                          </Avatar>
                          <span className="min-w-0">
                            <EntityPeek
                              kind="customer"
                              id={user.id}
                              href={`/admin/customers/${user.id}`}
                              className="block font-medium text-pn-green-700 underline-offset-4 hover:underline"
                            >
                              {user.name ?? "No name given"}
                            </EntityPeek>
                            <span className="block truncate text-xs text-muted-foreground md:hidden">
                              {user.email}
                            </span>
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="hidden text-sm md:table-cell">{user.email}</TableCell>
                      <TableCell className="hidden text-sm md:table-cell">
                        {user.phone ?? "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {user._count.orders}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <div className="flex flex-wrap gap-1">
                          {user.memberships.map((m) => (
                            <span
                              key={m.id}
                              className="inline-flex rounded-full bg-pn-neutral-200 px-2 py-0.5 text-xs text-pn-neutral-700"
                            >
                              {m.role.name.replace(/^Outlet /, "")}
                              {m.outlet ? ` · ${m.outlet.name}` : ""}
                            </span>
                          ))}
                          {user.memberships.length > 0 ? null : (segmentsByUser.get(user.id) ?? []).length === 0 ? (
                            <span className="text-sm text-muted-foreground">
                              None
                            </span>
                          ) : (
                            (segmentsByUser.get(user.id) ?? []).map(
                              (segment) => (
                                <span
                                  key={segment}
                                  className="inline-flex rounded-full bg-pn-sage-100 px-2 py-0.5 text-xs text-pn-green-700"
                                >
                                  {segmentLabel(segment)}
                                </span>
                              )
                            )
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="hidden text-sm whitespace-nowrap text-muted-foreground md:table-cell">
                        {formatDate(user.createdAt)}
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
              pathname="/admin/customers"
              searchParams={searchParams}
            />
          </>
        )}
      </Panel>
    </>
  );
}
