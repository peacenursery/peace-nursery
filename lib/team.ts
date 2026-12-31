import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { UserError } from "@/lib/user-error";
import { recordAudit } from "@/lib/audit";
import { RIDER_ROLE } from "@/lib/outlet-guard";
import { formatINR, toPaise } from "@/lib/commerce/money";

/** Roles that must always have someone, and what to say when the last one is being removed. */
const NEVER_EMPTY: Record<string, string> = {
  SUPER_ADMIN: "Peace Nursery needs at least one Super Admin. Give someone else that role first.",
  OUTLET_OWNER: "An outlet needs at least one owner",
};

/** Holds the role's row, so two people changing who has it take turns. */
export const lockRole = (tx: Prisma.TransactionClient, slug: string) =>
  tx.$queryRaw`SELECT "id" FROM "Role" WHERE "slug" = ${slug} FOR UPDATE`;

/**
 * Take one role away from one person: an outlet owner on their Team page
 * (which passes its own outletId) or a Super Admin on /admin/team. The caller
 * has checked they may.
 *
 * Someone with a delivery on the road, a failed one not back, or cash not
 * handed in stays until that's settled; deliveries they were assigned but
 * hadn't taken out go back to needing a rider. Neither applies while another
 * role still lets them deliver for the same outlet.
 */
export async function endMembership(id: string, outletId?: string) {
  const m = await prisma.membership.findFirst({
    where: { id, ...(outletId ? { outletId } : {}) },
    select: { id: true, userId: true, outletId: true, role: { select: { slug: true } } },
  });
  if (!m) throw new UserError("Member not found");
  const mustStay = NEVER_EMPTY[m.role.slug];
  const others = { id: { not: m.id }, outletId: m.outletId, role: { slug: m.role.slug } };
  if (mustStay && (await prisma.membership.count({ where: others })) === 0) throw new UserError(mustStay);

  const at = m.outletId;
  const leavesDelivery =
    at !== null &&
    (await prisma.membership.count({ where: { userId: m.userId, outletId: at, id: { not: m.id }, role: RIDER_ROLE } })) === 0;
  if (leavesDelivery) {
    // Not while they have plants or cash of ours: those have to come back first.
    const [out, failed, cash] = await Promise.all([
      prisma.delivery.count({ where: { outletId: at, riderId: m.userId, status: "OUT_FOR_DELIVERY" } }),
      prisma.delivery.count({ where: { outletId: at, riderId: m.userId, status: "DELIVERY_FAILED" } }),
      prisma.cashCollection.aggregate({
        where: { outletId: at, riderId: m.userId, mode: "CASH", depositedAt: null },
        _sum: { amount: true },
      }),
    ]);
    const cashPaise = toPaise(Number(cash._sum.amount ?? 0));
    const open = [
      out && `${out} ${out === 1 ? "delivery" : "deliveries"} out`,
      failed && `${failed} failed ${failed === 1 ? "delivery" : "deliveries"} not brought back`,
      cashPaise && `${formatINR(cashPaise)} cash not handed in`,
    ].filter(Boolean);
    if (open.length) throw new UserError(`Can't remove them yet: ${open.join(", ")}. Settle that first.`);
  }

  const unassigned = await prisma.$transaction(async (tx) => {
    // Counted again under the lock: two people removing each other at once
    // must not leave nobody.
    await lockRole(tx, m.role.slug);
    if (mustStay && (await tx.membership.count({ where: others })) === 0) throw new UserError(mustStay);
    await tx.membership.deleteMany({ where: { id: m.id } });
    if (!leavesDelivery) return 0;
    const freed = await tx.delivery.updateMany({
      where: { outletId: at, riderId: m.userId, status: { in: ["ACCEPTED", "PREPARING", "READY"] } },
      data: { riderId: null },
    });
    return freed.count;
  });
  await recordAudit({
    action: "DELETED",
    resource: "membership",
    resourceId: at ?? m.userId,
    oldData: { userId: m.userId, role: m.role.slug },
    newData: { unassignedDeliveries: unassigned },
  });
  return { unassigned };
}
