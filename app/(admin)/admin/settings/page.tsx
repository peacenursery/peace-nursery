export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/auth-guard";
import { PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function SettingsPage() {
  // Lists every role and its permission counts: the whole permission model,
  // so it needs `settings:read` of its own, not just "is staff".
  await requirePermissionOrRedirect("settings", "read");

  const roles = await prisma.role.findMany({
    include: { _count: { select: { memberships: true, rolePermissions: true } } },
    orderBy: [{ scope: "asc" }, { name: "asc" }],
  });

  return (
    <>
      <PageHeader
        title="Settings"
        description="Platform roles open the admin. Outlet roles are held per outlet."
      />

      <Panel title="Roles and permissions" bodyClassName="p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Role</TableHead>
                <TableHead>Scope</TableHead>
                <TableHead className="hidden md:table-cell">Slug</TableHead>
                <TableHead className="hidden md:table-cell">Description</TableHead>
                <TableHead className="text-right">Members</TableHead>
                <TableHead className="text-right">Permissions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {roles.map((role) => (
                <TableRow key={role.id}>
                  <TableCell className="font-medium">{role.name}</TableCell>
                  <TableCell>
                    <StatusPill
                      status={role.scope}
                      tone={role.scope === "PLATFORM" ? "info" : "neutral"}
                      label={role.scope === "PLATFORM" ? "Platform" : "Outlet"}
                    />
                  </TableCell>
                  <TableCell className="hidden font-mono text-xs md:table-cell">{role.slug}</TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                    {role.description ?? "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{role._count.memberships}</TableCell>
                  <TableCell className="text-right tabular-nums">{role._count.rolePermissions}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Panel>
    </>
  );
}
