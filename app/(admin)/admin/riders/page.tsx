export const dynamic = "force-dynamic";

import { Banknote, Bike, Truck } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/auth-guard";
import { RIDER_ROLE } from "@/lib/outlet-guard";
import { ACTIVE_RIDER_STATUSES, RIDER_WHERE } from "@/lib/admin/riders";
import { ADMIN_ITEMS_PER_PAGE } from "@/lib/constants";
import { pageSlice } from "@/lib/validation";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyRow, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { SearchInput } from "@/components/admin/search-input";
import { TextLink, inr } from "@/components/admin/detail-blocks";
import { StatusPill } from "@/components/shared/status-pill";

export default async function RidersPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermissionOrRedirect("outlet", "read");
  const searchParams = await props.searchParams;
  const search = typeof searchParams.search === "string" ? searchParams.search.trim().slice(0, 60) : "";
  const at = pageSlice(searchParams.page, ADMIN_ITEMS_PER_PAGE);

  const where = {
    ...RIDER_WHERE,
    ...(search
      ? {
          AND: [
            {
              OR: [
                { name: { contains: search, mode: "insensitive" as const } },
                { email: { contains: search, mode: "insensitive" as const } },
                { phone: { contains: search } },
                { loginPhone: { contains: search } },
              ],
            },
          ],
        }
      : {}),
  };

  const [riders, total, allRiders, outNow, heldTotal] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: at.skip,
      take: at.take,
      select: {
        id: true,
        name: true,
        phone: true,
        loginPhone: true,
        memberships: { where: { role: RIDER_ROLE }, select: { outlet: { select: { id: true, name: true } } } },
      },
    }),
    prisma.user.count({ where }),
    prisma.user.count({ where: RIDER_WHERE }),
    prisma.delivery.count({ where: { riderId: { not: null }, status: "OUT_FOR_DELIVERY" } }),
    prisma.cashCollection.aggregate({ where: { mode: "CASH", depositedAt: null }, _sum: { amount: true } }),
  ]);

  const ids = riders.map((r) => r.id);
  const [done, active, held] = ids.length
    ? await Promise.all([
        prisma.delivery.groupBy({ by: ["riderId"], where: { riderId: { in: ids }, status: "DELIVERED" }, _count: true }),
        prisma.delivery.groupBy({
          by: ["riderId"],
          where: { riderId: { in: ids }, status: { in: ACTIVE_RIDER_STATUSES } },
          _count: true,
        }),
        prisma.cashCollection.groupBy({
          by: ["riderId"],
          where: { riderId: { in: ids }, mode: "CASH", depositedAt: null },
          _sum: { amount: true },
        }),
      ])
    : [[], [], []];
  const doneBy = new Map(done.map((d) => [d.riderId, d._count]));
  const activeBy = new Map(active.map((d) => [d.riderId, d._count]));
  const heldBy = new Map(held.map((h) => [h.riderId, Number(h._sum.amount ?? 0)]));
  const cashHeld = Number(heldTotal._sum.amount ?? 0);

  return (
    <>
      <PageHeader title="Delivery people" description="Everyone who delivers for a shop, what they're carrying and the cash they hold." />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <StatTile label="Delivery people" value={allRiders} icon={<Bike aria-hidden />} />
        <StatTile label="Out delivering" value={outNow} hint="Deliveries on the road now" icon={<Truck aria-hidden />} />
        <StatTile
          label="Cash held by delivery people"
          value={inr(cashHeld)}
          hint="Collected, not yet handed in"
          tone={cashHeld > 0 ? "warning" : "default"}
          icon={<Banknote aria-hidden />}
        />
      </div>

      <Panel bodyClassName="p-0">
        <div className="border-b border-border px-5 py-4">
          <SearchInput placeholder="Name, email or phone…" label="Search delivery people" />
        </div>
        {riders.length === 0 ? (
          <EmptyRow
            message={search ? "No delivery people match that" : "No delivery people yet"}
            hint={search ? "Clear the search to see everyone." : "A shop adds delivery people from its Team page."}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Delivery person</TableHead>
                    <TableHead>Shop</TableHead>
                    <TableHead className="text-right">Delivered</TableHead>
                    <TableHead>Now</TableHead>
                    <TableHead className="text-right">Cash held</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {riders.map((r) => {
                    const outlets = [...new Map(r.memberships.map((m) => [m.outlet!.id, m.outlet!])).values()];
                    const busy = activeBy.get(r.id) ?? 0;
                    const cash = heldBy.get(r.id) ?? 0;
                    return (
                      <TableRow key={r.id}>
                        <TableCell className="min-w-40">
                          <TextLink href={`/admin/riders/${r.id}`} peek={{ kind: "rider", id: r.id }}>{r.name ?? "No name given"}</TextLink>
                          <span className="block text-xs text-muted-foreground">{r.phone ?? r.loginPhone ?? "No phone"}</span>
                        </TableCell>
                        <TableCell className="text-sm">
                          {outlets.length === 0 ? (
                            <span className="text-muted-foreground">No longer at a shop</span>
                          ) : (
                            outlets.map((o) => (
                              <span key={o.id} className="block">
                                <TextLink href={`/admin/outlets/${o.id}`}>{o.name}</TextLink>
                              </span>
                            ))
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{doneBy.get(r.id) ?? 0}</TableCell>
                        <TableCell>
                          {busy > 0 ? (
                            <StatusPill status="OUT_FOR_DELIVERY" label={`${busy} active`} />
                          ) : (
                            <span className="text-sm text-muted-foreground">Free</span>
                          )}
                        </TableCell>
                        <TableCell className={`text-right whitespace-nowrap tabular-nums ${cash > 0 ? "font-semibold text-pn-warning-ink" : ""}`}>
                          {inr(cash)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <AdminPagination
              page={at.page}
              totalPages={at.pages(total)}
              total={total}
              pathname="/admin/riders"
              searchParams={searchParams}
              noun={["delivery person", "delivery people"]}
            />
          </>
        )}
      </Panel>
    </>
  );
}
