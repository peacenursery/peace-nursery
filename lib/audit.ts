import "server-only";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";

export type AuditEntry = {
  action: string;
  resource: string;
  resourceId: string;
  oldData?: Record<string, unknown>;
  newData?: Record<string, unknown>;
};

/**
 * Write an audit row as whoever is signed in.
 *
 * Not a server action: it cannot be POSTed, so it needs no guard of its own —
 * every caller has already checked the permission for the change it records.
 * Outlet staff call this (they are not platform staff, so the admin-gated
 * `createAuditLog` action would refuse them). Never throws: a failed audit
 * write must not undo a change that already committed.
 */
export async function recordAudit(entry: AuditEntry): Promise<void> {
  try {
    const session = await auth();
    await prisma.auditLog.create({
      data: {
        actor: session?.user.email ?? session?.user.id ?? "system",
        action: entry.action,
        resource: entry.resource,
        resourceId: entry.resourceId,
        oldData: entry.oldData ? JSON.parse(JSON.stringify(entry.oldData)) : undefined,
        newData: entry.newData ? JSON.parse(JSON.stringify(entry.newData)) : undefined,
      },
    });
  } catch (error) {
    console.error("[audit] could not record", entry.resource, entry.resourceId, error);
  }
}
