"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { requireAdmin, requirePermission } from "@/lib/auth-guard";
import { ADMIN_ITEMS_PER_PAGE } from "@/lib/constants";

export async function createAuditLog(data: {
  action: string;
  resource: string;
  resourceId: string;
  oldData?: Record<string, unknown>;
  newData?: Record<string, unknown>;
}) {
  try {
    // Stays on the coarse staff gate on purpose. Every caller has already
    // checked its own permission, and requiring `settings:update` here would
    // mean an ORDER_MANAGER could change an order but not record that they
    // had — which is the wrong way round for an audit trail.
    await requireAdmin();
    const session = await auth();
    const actor = session?.user?.email ?? session?.user?.id ?? "system";

    const log = await prisma.auditLog.create({
      data: {
        actor,
        action: data.action,
        resource: data.resource,
        resourceId: data.resourceId,
        oldData: data.oldData ? JSON.parse(JSON.stringify(data.oldData)) : undefined,
        newData: data.newData ? JSON.parse(JSON.stringify(data.newData)) : undefined,
      },
    });

    return { success: true, log };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function getAuditLogs(
  params: { page?: number; resource?: string; actor?: string; limit?: number } = {}
) {
  await requirePermission("settings", "read");
  const { page = 1, resource, actor, limit = ADMIN_ITEMS_PER_PAGE } = params;

  const where: Record<string, unknown> = {};
  if (resource) where.resource = resource;
  if (actor) where.actor = { contains: actor, mode: "insensitive" };

  const [data, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.auditLog.count({ where }),
  ]);

  return {
    data,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}
