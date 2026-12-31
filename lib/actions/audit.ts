"use server";

import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guard";
import { ADMIN_ITEMS_PER_PAGE } from "@/lib/constants";
import { safePageNumber } from "@/lib/validation";

// Audit rows are written with recordAudit (lib/audit.ts), which is not a
// server action: as an action, any staff member could forge entries.

export async function getAuditLogs(
  params: { page?: number; resource?: string | string[]; actor?: string; limit?: number; start?: Date; end?: Date } = {}
) {
  await requirePermission("settings", "read");
  const { resource, actor, limit = ADMIN_ITEMS_PER_PAGE, start, end } = params;
  const page = safePageNumber(params.page);

  const where: Record<string, unknown> = {};
  if (resource) where.resource = Array.isArray(resource) ? { in: resource } : resource;
  if (start || end) where.createdAt = { ...(start ? { gte: start } : {}), ...(end ? { lt: end } : {}) };
  if (actor) {
    // Rows hold an email or a user id; people are looked for by name too.
    const people = await prisma.user.findMany({
      where: { OR: [{ name: { contains: actor, mode: "insensitive" } }, { phone: { contains: actor } }] },
      select: { id: true, email: true },
      take: 200,
    });
    where.OR = [
      { actor: { contains: actor, mode: "insensitive" } },
      { actor: { in: people.flatMap((u) => [u.id, u.email]).filter((v): v is string => !!v) } },
    ];
  }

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
