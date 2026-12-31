"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import type { PaginationParams, PaginatedResult } from "@/lib/types";
import { ADMIN_ITEMS_PER_PAGE } from "@/lib/constants";
import { requirePermission } from "@/lib/auth-guard";
import { addressSchema, addressUpdateSchema, idSchema, parseOrThrow, profileSchema } from "@/lib/validation";
import { UserError } from "@/lib/user-error";

export async function getCurrentUser() {
  const session = await auth();
  if (!session?.user?.id) return null;

  // Addresses only. The role join (Membership, then Role: two more queries) was
  // loaded here for every account, checkout and address page view, and none of
  // them reads it — admin access is decided by lib/auth-guard.ts, which queries
  // the roles itself.
  return prisma.user.findUnique({
    where: { id: session.user.id },
    include: {
      addresses: { orderBy: { isDefault: "desc" } },
    },
  });
}

export async function getUsers(params: PaginationParams & { kind?: "shoppers" | "staff" } = {}) {
  await requirePermission("user", "read");
  const { page = 1, limit = ADMIN_ITEMS_PER_PAGE, search, kind } = params;

  const where: Record<string, unknown> = {};
  // Staff hold a membership (platform or outlet role); shoppers hold none.
  if (kind === "staff") where.memberships = { some: {} };
  if (kind === "shoppers") where.memberships = { none: {} };
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
      { phone: { contains: search, mode: "insensitive" } },
    ];
  }

  const [data, total] = await Promise.all([
    prisma.user.findMany({
      where,
      include: {
        memberships: { include: { role: true, outlet: { select: { name: true } } } },
        _count: { select: { orders: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.user.count({ where }),
  ]);

  return {
    data,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  } satisfies PaginatedResult<typeof data[number]>;
}

export async function getUserById(id: string) {
  await requirePermission("user", "read");
  return prisma.user.findUnique({
    where: { id },
    include: {
      memberships: { include: { role: true, outlet: { select: { name: true } } } },
      addresses: true,
      orders: { orderBy: { createdAt: "desc" }, take: 10 },
    },
  });
}

export async function updateUserProfile(data: {
  name?: string;
  phone?: string;
  image?: string;
}) {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Not authenticated");

  // Parsed into an explicit set of fields rather than spread. `data` came
  // straight off the wire and went straight into prisma.user.update, so any
  // column name a caller chose to include was writable — `email` among them.
  // Anything not named here is now dropped rather than persisted.
  const fields = parseOrThrow(profileSchema, data ?? {});

  const user = await prisma.user.update({
    where: { id: session.user.id },
    data: {
      ...(fields.name !== undefined ? { name: fields.name } : {}),
      ...(fields.phone !== undefined ? { phone: fields.phone } : {}),
      ...(fields.image !== undefined ? { image: fields.image } : {}),
    },
    // Returned to the browser: never the password hash or login phone.
    select: { id: true, name: true, email: true, phone: true, image: true },
  });

  revalidatePath("/account");
  return user;
}

export async function createAddress(data: {
  label?: string;
  name: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string;
  landmark?: string;
  city: string;
  state: string;
  pincode: string;
  latitude?: number | null;
  longitude?: number | null;
  googlePlaceId?: string | null;
  isDefault?: boolean;
}) {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Not authenticated");

  // Same reasoning as updateUserProfile: parsed into named fields, never
  // spread. This also turns a missing required field into "Name is required"
  // instead of a PrismaClientValidationError shown to the customer.
  const fields = parseOrThrow(addressSchema, data ?? {});

  if (fields.isDefault) {
    await prisma.address.updateMany({
      where: { userId: session.user.id },
      data: { isDefault: false },
    });
  }

  const address = await prisma.address.create({
    data: { ...fields, userId: session.user.id },
  });

  revalidatePath("/account");
  return address;
}

export async function updateAddress(id: string, data: {
  label?: string;
  name?: string;
  phone?: string;
  addressLine1?: string;
  addressLine2?: string;
  landmark?: string;
  city?: string;
  state?: string;
  pincode?: string;
  // Editing an address used to drop these silently: the form has always sent
  // them, but they were absent from this signature, so the map pin and the
  // Places coordinates never survived an edit and zone matching fell back to
  // the pincode. `null` is a real value here — it clears a removed pin.
  latitude?: number | null;
  longitude?: number | null;
  googlePlaceId?: string | null;
  isDefault?: boolean;
}) {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Not authenticated");

  const addressId = parseOrThrow(idSchema, id);
  const fields = parseOrThrow(addressUpdateSchema, data ?? {});
  // updateMany scopes by userId directly rather than fetch-then-compare, and
  // a 0-count result (id exists but belongs to someone else, or doesn't
  // exist at all) becomes one generic error — never a leak of which. In one
  // transaction with the default reset, so a foreign id can't clear the
  // caller's default and leave none.
  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.address.updateMany({ where: { id: addressId, userId: session.user!.id! }, data: fields });
    if (updated.count > 0 && data.isDefault) {
      await tx.address.updateMany({
        where: { userId: session.user!.id!, id: { not: addressId } },
        data: { isDefault: false },
      });
    }
    return updated;
  });
  if (result.count === 0) throw new UserError("Address not found");

  const address = await prisma.address.findUniqueOrThrow({ where: { id: addressId } });

  revalidatePath("/account");
  return address;
}

export async function deleteAddress(id: string) {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Not authenticated");

  const addressId = parseOrThrow(idSchema, id);
  const result = await prisma.address.deleteMany({
    where: { id: addressId, userId: session.user.id },
  });
  if (result.count === 0) throw new UserError("Address not found");

  revalidatePath("/account");
}

export async function getCustomerCount() {
  await requirePermission("user", "read");
  return prisma.user.count();
}
