"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import type { PaginationParams, PaginatedResult } from "@/lib/types";
import { ADMIN_ITEMS_PER_PAGE } from "@/lib/constants";
import { requirePermission } from "@/lib/auth-guard";

export async function getCurrentUser() {
  const session = await auth();
  if (!session?.user?.id) return null;

  return prisma.user.findUnique({
    where: { id: session.user.id },
    include: {
      userRoles: { include: { role: true } },
      addresses: { orderBy: { isDefault: "desc" } },
    },
  });
}

export async function getUsers(params: PaginationParams = {}) {
  await requirePermission("user", "read");
  const { page = 1, limit = ADMIN_ITEMS_PER_PAGE, search } = params;

  const where: Record<string, unknown> = {};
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
        userRoles: { include: { role: true } },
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
      userRoles: { include: { role: true } },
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
  if (!session?.user?.id) throw new Error("Not authenticated");

  const user = await prisma.user.update({
    where: { id: session.user.id },
    data,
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
  if (!session?.user?.id) throw new Error("Not authenticated");

  if (data.isDefault) {
    await prisma.address.updateMany({
      where: { userId: session.user.id },
      data: { isDefault: false },
    });
  }

  const address = await prisma.address.create({
    data: { ...data, userId: session.user.id },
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
  if (!session?.user?.id) throw new Error("Not authenticated");

  if (data.isDefault) {
    await prisma.address.updateMany({
      where: { userId: session.user.id },
      data: { isDefault: false },
    });
  }

  // updateMany scopes by userId directly rather than fetch-then-compare, and
  // a 0-count result (id exists but belongs to someone else, or doesn't
  // exist at all) becomes one generic error — never a leak of which.
  const result = await prisma.address.updateMany({
    where: { id, userId: session.user.id },
    data,
  });
  if (result.count === 0) throw new Error("Address not found");

  const address = await prisma.address.findUniqueOrThrow({ where: { id } });

  revalidatePath("/account");
  return address;
}

export async function deleteAddress(id: string) {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");

  const result = await prisma.address.deleteMany({
    where: { id, userId: session.user.id },
  });
  if (result.count === 0) throw new Error("Address not found");

  revalidatePath("/account");
}

export async function getCustomerCount() {
  await requirePermission("user", "read");
  return prisma.user.count();
}
