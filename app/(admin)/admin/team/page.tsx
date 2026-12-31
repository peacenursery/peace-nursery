export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin, requireAdminOrRedirect } from "@/lib/auth-guard";
import { ADMIN_ITEMS_PER_PAGE } from "@/lib/constants";
import { pageSlice } from "@/lib/validation";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { SearchInput } from "@/components/admin/search-input";
import { AccessSheet } from "@/components/admin/team-access";

export const metadata = { title: "Team and access" };

/** Platform staff and shop owners: the roles only a Super Admin gives. */
const MANAGED = { OR: [{ outletId: null, role: { scope: "PLATFORM" } }, { role: { slug: "OUTLET_OWNER" } }] };

type Held = { id: string; role: { slug: string; name: string }; outlet: { name: string } | null };

function Roles({ of }: { of: Held[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {of.map((m) => (
        <li
          key={m.id}
          className={
            m.role.slug === "SUPER_ADMIN"
              ? "rounded-full bg-pn-green-700 px-2.5 py-1 text-xs font-semibold text-pn-neutral-0"
              : "rounded-full bg-pn-sage-100 px-2.5 py-1 text-xs font-semibold text-pn-green-700"
          }
        >
          {m.role.name}
          {m.outlet && ` · ${m.outlet.name}`}
        </li>
      ))}
    </ul>
  );
}

export default async function TeamPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireAdminOrRedirect();
  if (!(await isSuperAdmin(session.user.id))) redirect("/admin");
  const searchParams = await props.searchParams;
  const search = typeof searchParams.search === "string" ? searchParams.search.trim().slice(0, 60) : "";
  const at = pageSlice(searchParams.page, ADMIN_ITEMS_PER_PAGE);

  const contains = { contains: search, mode: "insensitive" as const };
  const where = {
    memberships: { some: MANAGED },
    ...(search ? { OR: [{ name: contains }, { email: contains }, { loginPhone: { contains: search } }] } : {}),
  };
  const [people, total, roles, outlets] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: at.skip,
      take: at.take,
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        loginPhone: true,
        memberships: {
          where: MANAGED,
          orderBy: { createdAt: "asc" },
          select: { id: true, role: { select: { slug: true, name: true } }, outlet: { select: { name: true } } },
        },
      },
    }),
    prisma.user.count({ where }),
    prisma.role.findMany({
      where: { OR: [{ scope: "PLATFORM" }, { slug: "OUTLET_OWNER" }] },
      select: { slug: true, name: true, description: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.outlet.findMany({ where: { status: { not: "REJECTED" } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  return (
    <>
      <PageHeader
        title="Team and access"
        description="Who runs Peace Nursery and who owns each shop. One person can have several roles with one login."
        actions={<AccessSheet roles={roles} outlets={outlets} />}
      />
      <Panel bodyClassName="p-0">
        <div className="border-b border-border px-5 py-4">
          <SearchInput placeholder="Name, email or phone…" label="Search the team" />
        </div>
        {people.length === 0 ? (
          <EmptyRow message="Nobody matches that" hint="Clear the search to see everyone." />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Person</TableHead>
                  <TableHead className="hidden md:table-cell">What they can do</TableHead>
                  <TableHead>
                    <span className="sr-only">Change</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {people.map((p) => {
                  const person = p.email ?? p.loginPhone ?? "";
                  const isSelf = p.id === session.user.id;
                  return (
                    <TableRow key={p.id}>
                      <TableCell className="whitespace-normal">
                        <span className="block font-semibold">
                          {p.name ?? person}
                          {isSelf && <span className="font-normal text-pn-neutral-650"> (you)</span>}
                        </span>
                        {p.name && <span className="block text-sm break-all text-pn-neutral-650">{person}</span>}
                        {p.email && !p.emailVerified && <span className="block text-sm text-pn-warning-ink">Hasn’t signed in yet</span>}
                        {/* On a phone the roles sit under the name, so Change stays on screen. */}
                        <div className="mt-2 md:hidden">
                          <Roles of={p.memberships} />
                        </div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <Roles of={p.memberships} />
                      </TableCell>
                      <TableCell className="w-[1%] text-right">
                        <AccessSheet
                          access={{
                            person,
                            name: p.name ?? person,
                            isSelf,
                            roles: p.memberships.map((m) => ({ id: m.id, slug: m.role.slug, name: m.role.name, outlet: m.outlet?.name ?? null })),
                          }}
                          roles={roles}
                          outlets={outlets}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <AdminPagination
              page={at.page}
              totalPages={at.pages(total)}
              total={total}
              pathname="/admin/team"
              searchParams={searchParams}
              noun={["person", "people"]}
            />
          </>
        )}
      </Panel>
    </>
  );
}
