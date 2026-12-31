import "server-only";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { UserError } from "@/lib/user-error";

/**
 * Platform (/admin) authorization.
 *
 * User -> Membership -> Role -> RolePermission -> Permission (prisma/seed.ts
 * holds the role → permission policy). A membership with no outletId is a
 * platform membership, and holding one is what makes someone platform staff.
 * Outlet memberships (outletId set) never open /admin and never count here —
 * an outlet owner is not platform staff.
 *
 * There is deliberately no parallel `isAdmin` boolean on User: a boolean
 * can't express "refunds but not catalogue", and it drifts from the roles.
 */
const PLATFORM_MEMBERSHIP = { outletId: null, role: { scope: "PLATFORM" } } as const;

/** True if the user holds at least one platform membership. */
export async function isAdminUser(userId: string): Promise<boolean> {
  const count = await prisma.membership.count({
    where: { userId, ...PLATFORM_MEMBERSHIP },
  });
  return count > 0;
}

/**
 * Guard for Server Actions that perform admin-only reads/writes.
 * Throws (does not redirect) — callers are actions invoked from client
 * components, not page renders, so a thrown Error surfaces as an action
 * error rather than a navigation.
 */
export async function requireAdmin() {
  const session = await auth();
  if (!session?.user?.id) {
    throw new UserError("Unauthorized: sign-in required");
  }
  if (!(await isAdminUser(session.user.id))) {
    throw new UserError("Unauthorized: admin role required");
  }
  return session;
}

/** A Super Admin: the only one who decides who else gets in. */
export async function isSuperAdmin(userId: string): Promise<boolean> {
  return (await prisma.membership.count({ where: { userId, outletId: null, role: { slug: "SUPER_ADMIN" } } })) > 0;
}

export async function requireSuperAdmin() {
  const session = await requireAdmin();
  if (!(await isSuperAdmin(session.user.id))) {
    throw new UserError("Unauthorized: only a Super Admin can change who has access");
  }
  return session;
}

/**
 * Fine-grained authorisation.
 *
 * The Permission rows (`product:create`, `inventory:adjust`, …) have been
 * seeded since the beginning and no action read them, so every staff member
 * could do everything: a CONTENT_MANAGER could refund an order and an ANALYST
 * could delete a product. `requireAdmin()` is still the coarse "is this person
 * staff" gate; this narrows it to what their roles actually grant.
 *
 * A user's permissions are the union across all their platform roles, so
 * someone holding two roles gets both sets. SUPER_ADMIN is mapped to every
 * permission in the seed and therefore keeps unrestricted access.
 */
export async function hasPermission(
  userId: string,
  resource: string,
  action: string
): Promise<boolean> {
  const count = await prisma.rolePermission.count({
    where: {
      permission: { resource, action },
      role: { memberships: { some: { userId, outletId: null } }, scope: "PLATFORM" },
    },
  });
  return count > 0;
}

/**
 * Guard for Server Actions that need a specific permission.
 *
 * Deliberately strict: staff, *and* the permission. There is no "allow if the
 * role has no mappings" escape hatch — that would reintroduce the hole this
 * closes, quietly, for exactly the roles nobody had configured. If a staff
 * member cannot do something they should, the fix is a RolePermission row, not
 * a weaker guard.
 */
export async function requirePermission(resource: string, action: string) {
  const session = await requireAdmin();

  if (!(await hasPermission(session.user!.id!, resource, action))) {
    throw new UserError(
      `Unauthorized: this account cannot ${action} ${resource}`
    );
  }
  return session;
}

/**
 * Non-throwing form, for pages that should show a viewer what they can see
 * rather than an error boundary.
 *
 * The dashboard is the case that forced this: it is the landing page for every
 * staff role, and it reads both analytics and orders. Once those became
 * separate permissions, a CATALOGUE_MANAGER signing in would have been thrown
 * straight into an error before seeing anything at all.
 */
export async function can(resource: string, action: string): Promise<boolean> {
  const session = await auth();
  if (!session?.user?.id) return false;
  if (!(await isAdminUser(session.user.id))) return false;
  return hasPermission(session.user.id, resource, action);
}

/**
 * Guard for the admin layout / admin pages. Redirects instead of throwing
 * so a non-admin visitor is bounced rather than shown an error boundary.
 */
export async function requireAdminOrRedirect() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/auth/login?callbackUrl=%2Fadmin");
  }
  if (!(await isAdminUser(session.user.id))) {
    redirect("/");
  }
  return session;
}

/**
 * Fine-grained version of the above, for a page whose own resource is narrower
 * than "is staff".
 *
 * `requirePermission` throws, which is right inside an action — the caller
 * handles it. Thrown from a page's render it reaches the error boundary, and a
 * staff member who simply lacks one grant is shown "something went wrong"
 * rather than being told they do not have access. This redirects to the admin
 * dashboard instead, the same way requireAdminOrRedirect bounces a non-admin.
 *
 * Use it in page components; keep requirePermission in server actions.
 */
export async function requirePermissionOrRedirect(resource: string, action: string) {
  const session = await requireAdminOrRedirect();
  if (!(await hasPermission(session.user!.id!, resource, action))) {
    redirect("/admin");
  }
  return session;
}

/**
 * Where someone lands after signing in when they didn't ask for a page
 * (plan §3): platform staff to /admin, outlet staff to /outlet, someone who
 * only rides to /rider, everyone else back to the shop. An explicit `next`
 * always wins.
 */
export async function landingFor(userId: string | undefined, next: string): Promise<string> {
  if (next !== "/" || !userId) return next;
  const memberships = await prisma.membership.findMany({
    where: { userId },
    select: { outletId: true, role: { select: { scope: true, slug: true } } },
  });
  if (memberships.some((m) => m.outletId === null && m.role.scope === "PLATFORM")) return "/admin";
  const atOutlets = memberships.filter((m) => m.outletId !== null);
  if (atOutlets.length > 0 && atOutlets.every((m) => m.role.slug === "RIDER")) return "/rider";
  if (atOutlets.length > 0) return "/outlet";
  return next;
}
