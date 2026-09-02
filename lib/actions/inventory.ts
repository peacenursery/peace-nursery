"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";

export async function getInventory(locationId?: string) {
  const where: Record<string, unknown> = {};
  if (locationId) where.fulfilmentLocationId = locationId;

  return prisma.inventory.findMany({
    where,
    include: {
      variant: {
        include: {
          product: {
            select: { id: true, name: true, slug: true, status: true },
          },
        },
      },
      fulfilmentLocation: { select: { id: true, name: true, city: true } },
    },
    orderBy: { updatedAt: "desc" },
  });
}

export async function getLowStockItems(threshold?: number) {
  return prisma.inventory.findMany({
    where: {
      available: { lte: threshold ?? prisma.inventory.fields.lowStockThreshold as unknown as number },
    },
    include: {
      variant: {
        include: {
          product: { select: { id: true, name: true, slug: true } },
        },
      },
      fulfilmentLocation: { select: { name: true } },
    },
    orderBy: { available: "asc" },
  });
}

export async function getLowStockCount() {
  return prisma.$queryRaw<[{ count: bigint }]>`
    SELECT COUNT(*) as count FROM "Inventory" WHERE available <= "lowStockThreshold"
  `.then((result) => Number(result[0]?.count ?? 0));
}

export async function adjustInventory(
  variantId: string,
  fulfilmentLocationId: string,
  adjustment: number,
  reason?: string
) {
  const inventory = await prisma.inventory.findUnique({
    where: { variantId_fulfilmentLocationId: { variantId, fulfilmentLocationId } },
  });

  if (!inventory) throw new Error("Inventory record not found");

  const newAvailable = inventory.available + adjustment;
  if (newAvailable < 0) throw new Error("Cannot reduce below zero");

  const updated = await prisma.inventory.update({
    where: { id: inventory.id },
    data: { available: newAvailable },
  });

  revalidatePath("/admin/products");
  return updated;
}

export async function getFulfilmentLocations() {
  return prisma.fulfilmentLocation.findMany({
    where: { isActive: true },
    include: { _count: { select: { inventory: true } } },
    orderBy: { name: "asc" },
  });
}

export async function getServiceZones() {
  return prisma.serviceZone.findMany({
    include: { fulfilmentLocation: { select: { name: true } } },
    orderBy: { name: "asc" },
  });
}
