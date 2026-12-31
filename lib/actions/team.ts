"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireSuperAdmin } from "@/lib/auth-guard";
import { recordAudit } from "@/lib/audit";
import { endMembership, lockRole } from "@/lib/team";
import { UserError } from "@/lib/user-error";
import { idSchema, parseOrThrow, signInIdSchema } from "@/lib/validation";

/**
 * Who may do what across Peace Nursery (/admin/team). Super Admins only. A
 * shop's own staff and delivery people are managed by its owner, on the
 * outlet's Team page.
 */

/**
 * Give someone a platform role, or make them the owner of a shop. A new email
 * or number gets an account with no password: only whoever receives the
 * sign-in code there can open it.
 */
export async function grantRole(input: { person: string; role: string; outletId?: string }) {
  await requireSuperAdmin();
  const target = parseOrThrow(signInIdSchema, input?.person);
  const slug = parseOrThrow(idSchema, input?.role);
  const role = await prisma.role.findUnique({ where: { slug }, select: { id: true, slug: true, name: true, scope: true } });
  if (!role || (role.scope !== "PLATFORM" && role.slug !== "OUTLET_OWNER")) throw new UserError("Choose what they can do");

  let outlet: { id: string; name: string } | null = null;
  if (role.slug === "OUTLET_OWNER") {
    outlet = await prisma.outlet.findUnique({
      where: { id: parseOrThrow(idSchema, input.outletId) },
      select: { id: true, name: true },
    });
    if (!outlet) throw new UserError("Choose their shop");
  }

  const outletId = outlet?.id ?? null;
  const userId = await prisma.$transaction(async (tx) => {
    // The unique index can't match a NULL outletId, so the lock is what stops
    // the same role being given twice at once.
    await lockRole(tx, role.slug);
    const user =
      (await tx.user.findFirst({
        where: "email" in target ? { email: { equals: target.email, mode: "insensitive" } } : { loginPhone: target.phone },
        select: { id: true },
      })) ??
      (await tx.user.create({
        data: "email" in target ? { email: target.email } : { loginPhone: target.phone, phone: target.phone.slice(3) },
        select: { id: true },
      }));
    const membership = { userId: user.id, roleId: role.id, outletId };
    if (await tx.membership.findFirst({ where: membership, select: { id: true } })) {
      throw new UserError(`They already have this: ${role.name}${outlet ? ` of ${outlet.name}` : ""}`);
    }
    await tx.membership.create({ data: membership });
    return user.id;
  });

  await recordAudit({
    action: "CREATED",
    resource: "membership",
    resourceId: outletId ?? userId,
    newData: { userId, role: role.slug, via: "admin" },
  });
  revalidatePath("/admin/team");
  return { ok: true };
}

/** Take one platform role, or one shop, away from someone. It stops working at once. */
export async function removeRole(membershipId: string) {
  await requireSuperAdmin();
  const id = parseOrThrow(idSchema, membershipId);
  const managed = await prisma.membership.count({
    where: { id, OR: [{ outletId: null, role: { scope: "PLATFORM" } }, { role: { slug: "OUTLET_OWNER" } }] },
  });
  if (!managed) throw new UserError("Member not found");
  const { unassigned } = await endMembership(id);
  revalidatePath("/admin/team");
  return { ok: true, unassigned };
}
