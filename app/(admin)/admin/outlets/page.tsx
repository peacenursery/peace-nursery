export const dynamic = "force-dynamic";

import Link from "next/link";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { pageSlice } from "@/lib/validation";
import { ADMIN_ITEMS_PER_PAGE } from "@/lib/constants";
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
import { EmptyRow, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { AdminPagination, FilterTabs } from "@/components/admin/admin-pagination";
import { SearchInput } from "@/components/admin/search-input";
import { StatusPill } from "@/components/shared/status-pill";
import { OutletFormDialog } from "@/components/admin/outlet-form-dialog";

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Active",
  APPLIED: "Applied",
  PAUSED: "Paused",
  SUSPENDED: "Suspended",
  REJECTED: "Rejected",
  CLOSED: "Closed",
};

export default async function OutletsPage(props: PageProps<"/admin/outlets">) {
  await requirePermissionOrRedirect("outlet", "read");
  const searchParams = await props.searchParams;
  const type = searchParams.type === "OWN" || searchParams.type === "PARTNER" ? searchParams.type : undefined;
  const status = typeof searchParams.status === "string" ? searchParams.status : undefined;
  const search = typeof searchParams.search === "string" ? searchParams.search.trim().slice(0, 100) : "";
  const at = pageSlice(searchParams.page, ADMIN_ITEMS_PER_PAGE);
  const where: Prisma.OutletWhereInput = {
    ...(type && { type }),
    ...(status && { status }),
    ...(search && {
      OR: [{ name: { contains: search, mode: "insensitive" } }, { city: { contains: search, mode: "insensitive" } }],
    }),
  };
  const [outlets, total, byType, byStatus] = await Promise.all([
    prisma.outlet.findMany({
      where,
      include: { _count: { select: { inventory: true, serviceAreas: true, products: true } } },
      orderBy: [{ type: "asc" }, { name: "asc" }, { id: "asc" }],
      skip: at.skip,
      take: at.take,
    }),
    prisma.outlet.count({ where }),
    prisma.outlet.groupBy({ by: ["type"], _count: true }),
    prisma.outlet.groupBy({ by: ["status"], _count: true }),
  ]);
  const typeCount = (t: string) => byType.find((r) => r.type === t)?._count ?? 0;
  const statusCount = (s: string) => byStatus.find((r) => r.status === s)?._count ?? 0;
  const statuses = byStatus.map((r) => r.status);
  const anyOutlets = byType.length > 0;
  const quality = new Map(await Promise.all(outlets.map(async (o) => [o.id, await qualityScore(o.id)] as const)));

  return (
    <>
      <PageHeader
        title="Shops"
        description="Every shop that holds stock and delivers: your own and partners."
        actions={<OutletFormDialog />}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Live" value={statusCount("ACTIVE")} hint="Taking orders" />
        <StatTile label="Your own" value={typeCount("OWN")} />
        <StatTile label="Partners" value={typeCount("PARTNER")} />
        <StatTile
          label="Applications"
          value={statusCount("APPLIED")}
          tone={statusCount("APPLIED") ? "warning" : "default"}
          hint="Waiting on a visit"
          href="/admin/approvals"
        />
      </div>

      <Panel bodyClassName="p-0">
        <div className="space-y-3 border-b border-border px-5 py-4">
          <SearchInput placeholder="Shop name or city…" label="Search shops" />
          <div className="flex items-baseline gap-3">
            <span className="w-12 shrink-0 text-xs text-muted-foreground">Type</span>
            <FilterTabs
              param="type"
              label="Filter by shop type"
              options={[
                { value: "OWN", label: "Own", count: typeCount("OWN") },
                { value: "PARTNER", label: "Partner", count: typeCount("PARTNER") },
              ]}
              active={type}
              pathname="/admin/outlets"
              searchParams={searchParams}
            />
          </div>
          <div className="flex items-baseline gap-3">
            <span className="w-12 shrink-0 text-xs text-muted-foreground">Status</span>
            <FilterTabs
              param="status"
              label="Filter by status"
              options={statuses.map((s) => ({ value: s, label: STATUS_LABELS[s] ?? s, count: statusCount(s) }))}
              active={status}
              pathname="/admin/outlets"
              searchParams={searchParams}
            />
          </div>
        </div>
        {outlets.length === 0 ? (
          !anyOutlets ? (
            <EmptyRow message="No shops yet" hint="Add Peace Nursery's own nursery first." />
          ) : (
            <EmptyRow message="No shops match that" hint="Clear the search or filters to see them all." />
          )
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Shop</TableHead>
                  <TableHead className="hidden md:table-cell">Type</TableHead>
                  <TableHead className="hidden sm:table-cell">Status</TableHead>
                  <TableHead className="hidden md:table-cell">City</TableHead>
                  <TableHead className="hidden md:table-cell">Delivers</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Stock lines</TableHead>
                  <TableHead className="hidden text-right xl:table-cell">Own products</TableHead>
                  <TableHead className="text-right">Quality, 60 days</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {outlets.map((outlet) => (
                  <TableRow key={outlet.id}>
                    <TableCell className="min-w-36 font-medium whitespace-normal">
                      <Link href={`/admin/outlets/${outlet.id}`} className="hover:underline">
                        {outlet.name}
                      </Link>
                      <span className="block text-xs font-normal text-muted-foreground md:hidden">
                        {outlet.type === "OWN" ? "Own" : "Partner"} · {outlet.city}
                      </span>
                      <StatusPill className="mt-1 flex w-fit sm:hidden" status={outlet.status} />
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <StatusPill
                        status={outlet.type}
                        tone={outlet.type === "OWN" ? "progress" : "neutral"}
                        label={outlet.type === "OWN" ? "Own" : "Partner"}
                      />
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <StatusPill status={outlet.status} />
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{outlet.city}</TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                      {outlet._count.serviceAreas}{" "}
                      {outlet._count.serviceAreas === 1 ? "area" : "areas"}
                      {outlet.courierEnabled && " · courier"}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">{outlet._count.inventory}</TableCell>
                    <TableCell className="hidden text-right tabular-nums xl:table-cell">{outlet._count.products}</TableCell>
                    <TableCell className="text-right text-sm tabular-nums">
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
        <AdminPagination
          page={at.page}
          totalPages={at.pages(total)}
          total={total}
          pathname="/admin/outlets"
          searchParams={searchParams}
          noun={["shop", "shops"]}
        />
      </Panel>
    </>
  );
}
