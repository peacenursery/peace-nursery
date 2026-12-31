"use server";

import { prisma } from "@/lib/prisma";
import { SOLD_ONLINE } from "@/lib/constants";
import { requirePermission } from "@/lib/auth-guard";
import { recordAudit } from "@/lib/audit";
import { invalidateCollections } from "@/lib/cache/invalidate";
import { getCachedCollections } from "@/lib/data/catalogue";
import { idSchema } from "@/lib/validation";
import { guardInput } from "@/lib/validation/request-guard";
import {
  createCollectionSchema,
  updateCollectionSchema,
} from "@/lib/validation/catalog";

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
        where: { product: SOLD_ONLINE },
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
  startDate?: Date;
  endDate?: Date;
}) {
  await requirePermission("category", "create");
  const fields = guardInput(createCollectionSchema, data ?? {});
  const collection = await prisma.collection.create({ data: fields });
  await recordAudit({ action: "CREATED", resource: "collection", resourceId: collection.id, newData: { name: collection.name } });
  invalidateCollections();
  return collection;
}

export async function updateCollection(
  id: string,
  data: {
    name?: string;
    description?: string;
    image?: string;
    isActive?: boolean;
  }
) {
  await requirePermission("category", "update");
  const collectionId = guardInput(idSchema, id);
  const fields = guardInput(updateCollectionSchema, data ?? {});
  const collection = await prisma.collection.update({
    where: { id: collectionId },
    data: fields,
  });
  await recordAudit({ action: "UPDATED", resource: "collection", resourceId: collection.id, newData: { name: collection.name } });
  invalidateCollections();
  return collection;
}
