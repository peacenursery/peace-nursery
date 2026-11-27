"use server";

import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guard";
import { ADMIN_ITEMS_PER_PAGE } from "@/lib/constants";

// Audit rows are written with recordAudit (lib/audit.ts), which is not a
// server action: as an action, any staff member could forge entries.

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
