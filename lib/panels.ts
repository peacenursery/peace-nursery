import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { RIDER_ROLE } from "@/lib/outlet-guard";

export type Panel = { kind: "shop" | "admin" | "outlet" | "rider"; label: string; detail: string; href: string };

/**
 * Every part of the site this person can open. One login can hold several
 * roles: Peace Nursery staff, an owner of two shops and a delivery person.
 * Only decides what the "Switch panel" menu lists; each panel checks access
 * itself.
 */
export const panelsFor = cache(async (userId: string): Promise<Panel[]> => {
  const [memberships, riding] = await Promise.all([
    prisma.membership.findMany({
      where: { userId, role: { slug: { not: "RIDER" } } },
      select: { role: { select: { name: true, scope: true } }, outlet: { select: { slug: true, name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.membership.count({ where: { userId, role: RIDER_ROLE } }),
  ]);
  const panels: Panel[] = [{ kind: "shop", label: "Customer website", detail: "What customers see", href: "/" }];
  if (memberships.some((m) => !m.outlet && m.role.scope === "PLATFORM")) {
    panels.push({ kind: "admin", label: "Admin", detail: "All of Peace Nursery", href: "/admin" });
  }
  for (const [slug, m] of new Map(memberships.filter((m) => m.outlet).map((m) => [m.outlet!.slug, m]))) {
    panels.push({ kind: "outlet", label: m.outlet!.name, detail: m.role.name, href: `/outlet/${slug}` });
  }
  if (riding > 0) panels.push({ kind: "rider", label: "Delivery", detail: "Orders to take out", href: "/rider" });
  return panels;
});
