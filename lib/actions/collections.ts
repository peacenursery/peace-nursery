"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath, updateTag } from "next/cache";
import { requirePermission } from "@/lib/auth-guard";
import { CACHE_TAGS, getCachedCollections } from "@/lib/data/catalogue";

export async function getCollections() {
  // Shared by every visitor; served from the data cache. Create/update below
  // expire the tag so the admin sees their change on the next load.
  return getCachedCollections();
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
  updateTag(CACHE_TAGS.collections);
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
  updateTag(CACHE_TAGS.collections);
  revalidatePath("/admin/collections");
  return collection;
}
