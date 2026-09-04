import "server-only";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Admin-panel authorization.
 *
 * The role system already models this properly (User -> UserRole -> Role ->
 * RolePermission -> Permission, see prisma/schema.prisma and prisma/seed.ts).
 * There is deliberately no parallel `isAdmin` boolean on User — see
 * docs/Features_V2.md §4, which explicitly forbids that shortcut.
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
