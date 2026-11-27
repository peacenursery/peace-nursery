import "server-only";
import { prisma } from "@/lib/prisma";
import { createNotification } from "@/lib/notify";
import { recordAudit } from "@/lib/audit";
import { invalidateLocations } from "@/lib/cache/invalidate";
import { daysAgo } from "@/lib/outlet-products";
import { rerouteOutletOffers } from "@/lib/deliveries";
import {
  QUALITY_ALERT_SCORE,
  QUALITY_MIN_DELIVERIES,
  QUALITY_SUSPEND_SCORE,
  QUALITY_WINDOW_DAYS,
} from "@/lib/constants";

/**
 * Outlet quality (plan §10): 1 − upheld quality complaints ÷ deliveries over
 * the last QUALITY_WINDOW_DAYS. Null below QUALITY_MIN_DELIVERIES: two
 * deliveries and one bad plant is not a 50% outlet.
 */
export function scoreFrom(delivered: number, upheld: number): number | null {
  if (delivered < QUALITY_MIN_DELIVERIES) return null;
  return Math.max(0, 1 - upheld / delivered);
}

export async function qualityScore(outletId: string) {
  const since = daysAgo(QUALITY_WINDOW_DAYS);
  const [delivered, upheld] = await Promise.all([
    prisma.delivery.count({ where: { outletId, status: "DELIVERED", deliveredAt: { gte: since } } }),
    prisma.returnRequest.count({
      where: {
        delivery: { outletId },
        outletAtFault: true,
        resolution: { not: "REJECT" },
        resolvedAt: { gte: since },
      },
    }),
  ]);
  return { delivered, upheld, score: scoreFrom(delivered, upheld) };
}

/** Scores for many outlets in two queries; outlets below the minimum are absent. */
export async function qualityScores(outletIds: string[]): Promise<Map<string, number>> {
  if (outletIds.length === 0) return new Map();
  const since = daysAgo(QUALITY_WINDOW_DAYS);
  const [delivered, upheld] = await Promise.all([
    prisma.delivery.groupBy({
      by: ["outletId"],
      where: { outletId: { in: outletIds }, status: "DELIVERED", deliveredAt: { gte: since } },
      _count: { _all: true },
    }),
    prisma.returnRequest.findMany({
      where: {
        delivery: { outletId: { in: outletIds } },
        outletAtFault: true,
        resolution: { not: "REJECT" },
        resolvedAt: { gte: since },
      },
      select: { delivery: { select: { outletId: true } } },
    }),
  ]);
  const bad = new Map<string, number>();
  for (const r of upheld) {
    const id = r.delivery?.outletId;
    if (id) bad.set(id, (bad.get(id) ?? 0) + 1);
  }
  const scores = new Map<string, number>();
  for (const d of delivered) {
    const score = d.outletId ? scoreFrom(d._count._all, bad.get(d.outletId) ?? 0) : null;
    if (d.outletId && score !== null) scores.set(d.outletId, score);
  }
  return scores;
}

/**
 * After an upheld complaint: below ALERT, the people who can suspend outlets
 * are told; below SUSPEND, a partner is suspended — routing and its products
 * stop at once, offers it hasn't accepted go to the next outlet, deliveries
 * it already accepted carry on. Own outlets are
 * only ever alerted on. Returns what happened.
 */
export async function checkQuality(outletId: string): Promise<"ok" | "alert" | "suspended"> {
  const [{ score, delivered, upheld }, outlet] = await Promise.all([
    qualityScore(outletId),
    prisma.outlet.findUnique({ where: { id: outletId }, select: { name: true, slug: true, type: true, status: true } }),
  ]);
  if (score === null || !outlet || score >= QUALITY_ALERT_SCORE) return "ok";
  const pct = `${Math.round(score * 100)}% (${upheld} upheld of ${delivered} delivered)`;

  let suspended = false;
  if (score < QUALITY_SUSPEND_SCORE && outlet.type === "PARTNER" && outlet.status === "ACTIVE") {
    const won = await prisma.outlet.updateMany({ where: { id: outletId, status: "ACTIVE" }, data: { status: "SUSPENDED" } });
    suspended = won.count > 0;
    if (suspended) {
      // Outside a server action (a script, a cron) there's no tag to update;
      // the gate's cache then catches up on its own revalidation.
      try {
        invalidateLocations();
      } catch {}
      await rerouteOutletOffers(outletId, "Store suspended");
      await recordAudit({
        action: "STATUS_CHANGED",
        resource: "outlet",
        resourceId: outletId,
        oldData: { status: "ACTIVE" },
        newData: { status: "SUSPENDED", reason: `Quality score ${pct}` },
      });
      const team = await prisma.membership.findMany({
        where: { outletId, role: { slug: { in: ["OUTLET_OWNER", "OUTLET_MANAGER"] } } },
        select: { userId: true },
      });
      for (const userId of new Set(team.map((m) => m.userId))) {
        await createNotification({
          userId,
          type: "SYSTEM",
          title: "Your store is paused",
          message: `Too many upheld complaints: quality ${pct}. Orders already accepted carry on. Talk to Peace Nursery to reopen.`,
          link: `/outlet/${outlet.slug}`,
        });
      }
    }
  }

  const staff = await prisma.membership.findMany({
    where: {
      outletId: null,
      role: { rolePermissions: { some: { permission: { resource: "outlet", action: "suspend" } } } },
    },
    select: { userId: true },
  });
  for (const userId of new Set(staff.map((m) => m.userId))) {
    await createNotification({
      userId,
      type: "SYSTEM",
      title: suspended ? `${outlet.name} suspended for quality` : `${outlet.name}: quality falling`,
      message: `Quality ${pct} over ${QUALITY_WINDOW_DAYS} days.`,
      link: "/admin/outlets",
    });
  }
  return suspended ? "suspended" : "alert";
}
