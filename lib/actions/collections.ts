"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth-guard";

export async function getCollections() {
  return prisma.collection.findMany({
    where: { isActive: true },
    include: { _count: { select: { products: true } } },
    orderBy: { sortOrder: "asc" },
  });
}

export async function getCollectionBySlug(slug: string) {
  return prisma.collection.findUnique({
    where: { slug },
    include: {
      products: {
        include: {
          product: {
            include: {
              variants: { orderBy: { price: "asc" }, take: 1 },
              media: { where: { isPrimary: true }, take: 1 },
            },
          },
        },
        orderBy: { sortOrder: "asc" },
      },
    },
  });
}

export async function createCollection(data: {
  name: string;
  slug: string;
  description?: string;
  image?: string;
  commerceMode?: string;
  startDate?: Date;
  endDate?: Date;
}) {
  await requirePermission("category", "create");
  const collection = await prisma.collection.create({ data });
  revalidatePath("/admin/collections");
  return collection;
}

export async function updateCollection(
  id: string,
  data: {
    name?: string;
    description?: string;
    image?: string;
    isActive?: boolean;
    commerceMode?: string;
  }
) {
  await requirePermission("category", "update");
  const collection = await prisma.collection.update({ where: { id }, data });
  revalidatePath("/admin/collections");
  return collection;
}
