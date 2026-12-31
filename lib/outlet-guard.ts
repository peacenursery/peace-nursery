import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/auth-guard";
import { UserError } from "@/lib/user-error";

/**
 * Outlet-panel authorization (docs/MARKETPLACE_PLAN.md §3).
 *
 * Every outlet action names the outlet by slug, and this resolves it to the
 * caller's own membership. The outlet id used afterwards always comes from
 * that membership row, never from the request — so changing a slug or an id
 * in a URL or a POST body can only ever reach an outlet the caller belongs
 * to (PRD §16). A slug the caller has no membership for is "not found", not
 * "forbidden": it does not confirm that the outlet exists.
 *
 * Permissions are the union across the caller's roles AT THAT OUTLET. An
 * owner of one outlet holds nothing at another.
 */

export type OutletAccess = {
  userId: string;
  outlet: { id: string; slug: string; name: string; type: string; status: string };
  permissions: Set<string>;
  /**
   * Peace Nursery staff looking at the panel ("View as outlet"): pages show
   * what the owner sees, but every action still goes through requireOutlet,
   * which only a real member passes — so nothing can be changed.
   */
  viewer?: true;
};

/** Every outlet the user belongs to, with their roles there. */
export const outletMembershipsFor = cache(async (userId: string) =>
  prisma.membership.findMany({
    where: { userId, outletId: { not: null }, role: { scope: "OUTLET" } },
    select: {
      role: { select: { name: true, slug: true } },
      outlet: { select: { id: true, slug: true, name: true, status: true } },
    },
    orderBy: { createdAt: "asc" },
  })
);

const loadAccess = cache(async (userId: string, slug: string): Promise<OutletAccess | null> => {
  const memberships = await prisma.membership.findMany({
    where: { userId, outlet: { slug }, role: { scope: "OUTLET" } },
    select: {
      outlet: { select: { id: true, slug: true, name: true, type: true, status: true } },
      role: {
        select: {
          rolePermissions: {
            select: { permission: { select: { resource: true, action: true } } },
          },
        },
      },
    },
  });
  const first = memberships[0];
  if (!first?.outlet) return null;

  const permissions = new Set<string>();
  for (const m of memberships) {
    for (const rp of m.role.rolePermissions) {
      permissions.add(`${rp.permission.resource}:${rp.permission.action}`);
    }
  }
  return { userId, outlet: first.outlet, permissions };
});

/**
 * Guard for outlet server actions. Throws — the caller is an action, so the
 * error surfaces to the form rather than as a navigation.
 */
export async function requireOutlet(
  slug: string,
  resource: string,
  action: string
): Promise<OutletAccess> {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Unauthorized: sign-in required");
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,80}$/.test(slug)) {
    throw new UserError("Unauthorized: outlet not found");
  }

  const access = await loadAccess(session.user.id, slug);
  if (!access) throw new UserError("Unauthorized: outlet not found");
  if (!access.permissions.has(`${resource}:${action}`)) {
    throw new UserError(`Unauthorized: this account cannot ${action} ${resource}`);
  }
  // Reaching people outside the outlet — inviting a team (a WhatsApp message
  // from our sender) or offering customers a coupon — waits until Peace
  // Nursery has approved the outlet. Anyone signed in can start an
  // application, so an unreviewed one must not speak for us. Running orders,
  // stock and earnings stay open: a suspended outlet still finishes and gets
  // paid for what it already took.
  if (NEEDS_ACTIVE_OUTLET.has(resource) && access.outlet.status !== "ACTIVE") {
    throw new UserError("Unauthorized: this works once Peace Nursery has approved the outlet");
  }
  return access;
}

const NEEDS_ACTIVE_OUTLET = new Set(["outlet_team", "outlet_coupon"]);

/**
 * Any member of the outlet except a rider (riders have their own app). For
 * things every team member may do, like writing to Peace Nursery support.
 */
export async function requireOutletMember(slug: string): Promise<OutletAccess> {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Unauthorized: sign-in required");
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,80}$/.test(slug)) throw new UserError("Unauthorized: outlet not found");
  const access = await loadAccess(session.user.id, slug);
  if (!access) throw new UserError("Unauthorized: outlet not found");
  if (await isRiderOnly(session.user.id, access.outlet.id)) throw new UserError("Unauthorized: delivery people use the delivery app");
  return access;
}

/**
 * One person can be Peace Nursery staff and part of a partner shop. They can't
 * decide on that shop's products, commission or money: someone else has to.
 * Our own shops are exempt, as nothing of theirs is approved or paid out.
 */
export async function refuseOwnShop(userId: string, outletId: string | null | undefined) {
  if (outletId && (await prisma.membership.count({ where: { userId, outletId, outlet: { type: "PARTNER" } } })) > 0) {
    throw new UserError("This is your own shop. Someone else at Peace Nursery has to decide this.");
  }
}

async function isRiderOnly(userId: string, outletId: string) {
  const roles = await prisma.membership.findMany({ where: { userId, outletId }, select: { role: { select: { slug: true } } } });
  return roles.every((r) => r.role.slug === "RIDER");
}

/**
 * Guard for outlet pages: bounces the signed-out to login, and answers 404
 * for an outlet the visitor does not belong to.
 */
export async function requireOutletPage(slug: string): Promise<OutletAccess> {
  const session = await auth();
  if (!session?.user?.id) redirect(`/auth/login?next=${encodeURIComponent(`/outlet/${slug}`)}`);
  const access = (await loadAccess(session.user.id, slug)) ?? (await staffViewer(session.user.id, slug));
  if (!access) notFound();
  return access;
}

/**
 * Platform staff who may read outlets see any outlet's panel as its owner
 * would, read-only. Pages decide what to show from the owner's permissions;
 * writes are refused by the actions themselves (requireOutlet).
 */
const staffViewer = cache(async (userId: string, slug: string): Promise<OutletAccess | null> => {
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  if (!(await hasPermission(userId, "outlet", "read"))) return null;
  const [outlet, owner] = await Promise.all([
    prisma.outlet.findUnique({ where: { slug }, select: { id: true, slug: true, name: true, type: true, status: true } }),
    prisma.role.findUnique({
      where: { slug: "OUTLET_OWNER" },
      select: { rolePermissions: { select: { permission: { select: { resource: true, action: true } } } } },
    }),
  ]);
  if (!outlet) return null;
  const permissions = new Set((owner?.rolePermissions ?? []).map((rp) => `${rp.permission.resource}:${rp.permission.action}`));
  return { userId, outlet, permissions, viewer: true };
});

/** Non-throwing check for showing or hiding a control. */
export function outletCan(access: OutletAccess, resource: string, action: string): boolean {
  return access.permissions.has(`${resource}:${action}`);
}

/**
 * May this user upload catalogue media for an outlet — product photos or
 * store branding? True when any of their outlet roles can create products or
 * edit the store profile AT AN ACTIVE OUTLET.
 *
 * Active, not merely applied: applying is self-service, so "owns an APPLIED
 * outlet" is something any signed-in user can give themselves, and it must
 * not be a key to the public bucket.
 */
export async function canUploadOutletMedia(userId: string): Promise<boolean> {
  const count = await prisma.membership.count({
    where: {
      userId,
      outlet: { status: "ACTIVE" },
      role: {
        scope: "OUTLET",
        rolePermissions: {
          some: {
            permission: {
              OR: [
                { resource: "outlet_product", action: "create" },
                { resource: "outlet_profile", action: "update" },
              ],
            },
          },
        },
      },
    },
  });
  return count > 0;
}

export const RIDER_ROLE = {
  scope: "OUTLET",
  rolePermissions: { some: { permission: { resource: "outlet_rider", action: "deliver" } } },
} as const;

/** Does this user deliver for this outlet (a role there with outlet_rider:deliver)? */
export async function isRiderAt(userId: string, outletId: string): Promise<boolean> {
  return (await prisma.membership.count({ where: { userId, outletId, role: RIDER_ROLE } })) > 0;
}

/** The people who can take an outlet's deliveries out, for the rider picker. */
export async function outletRiders(outletId: string) {
  const members = await prisma.membership.findMany({
    where: { outletId, role: RIDER_ROLE },
    select: { user: { select: { id: true, name: true, email: true, phone: true } } },
  });
  return [...new Map(members.map((m) => [m.user.id, m.user])).values()];
}
