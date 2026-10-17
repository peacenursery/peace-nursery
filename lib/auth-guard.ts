import "server-only";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Admin-panel authorization.
 *
 * The role system already models this properly (User -> UserRole -> Role ->
 * RolePermission -> Permission, see prisma/schema.prisma and prisma/seed.ts).
 * There is deliberately no parallel `isAdmin` boolean on User: a boolean
 * can't express "refunds but not catalogue", and it drifts from the roles.
 *
 * Every seeded role except CUSTOMER is a staff role that should be able to
 * reach the admin panel (SUPER_ADMIN, ADMIN, CATALOGUE_MANAGER,
 * INVENTORY_MANAGER, ORDER_MANAGER, QUICK_OPERATIONS, DELIVERY_MANAGER,
 * CUSTOMER_SUPPORT, MARKETING_MANAGER, CONTENT_MANAGER, FINANCE_MANAGER,
 * ANALYST). Fine-grained per-permission gating (product:create vs
 * inventory:adjust, etc.) is not wired into individual admin pages/actions
 * yet — this fix establishes the coarse "is this person staff at all" gate
 * that was completely missing. Narrowing to per-permission checks is future
 * work, not part of this security fix.
 */
const CUSTOMER_ROLE_SLUG = "CUSTOMER";

/**
 * True if the given user holds at least one non-CUSTOMER role, i.e. is
 * staff and may access the admin panel.
 */
export async function isAdminUser(userId: string): Promise<boolean> {
  const count = await prisma.userRole.count({
    where: {
      userId,
      role: { slug: { not: CUSTOMER_ROLE_SLUG } },
    },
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
    throw new Error("Unauthorized: sign-in required");
  }
  if (!(await isAdminUser(session.user.id))) {
    throw new Error("Unauthorized: admin role required");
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
 * A user's permissions are the union across all their roles, so someone
 * holding two roles gets both sets. SUPER_ADMIN is mapped to every permission
 * in the seed and therefore keeps unrestricted access.
 */
export async function hasPermission(
  userId: string,
  resource: string,
  action: string
): Promise<boolean> {
  const count = await prisma.rolePermission.count({
    where: {
      permission: { resource, action },
      role: { userRoles: { some: { userId } } },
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
    throw new Error(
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
