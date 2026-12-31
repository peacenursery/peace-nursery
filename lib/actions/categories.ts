"use server";

import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guard";
import { recordAudit as createAuditLog } from "@/lib/audit";
import { invalidateCategories } from "@/lib/cache/invalidate";
import { getCachedCategories } from "@/lib/data/catalogue";
import { idSchema } from "@/lib/validation";
import {
  createCategorySchema,
  updateCategorySchema,
} from "@/lib/validation/catalog";
import { guardInput } from "@/lib/validation/request-guard";
import { UserError } from "@/lib/user-error";

// getCategories (active only) and getCategoryBySlug back the public shop
// nav/pages — deliberately NOT guarded.
export async function getCategories() {
  // The nav renders this on every page, and it is identical for every visitor,
  // so it comes from the shared data cache — see lib/data/catalogue.ts. The
  // admin mutations below expire the tag.
  return getCachedCategories();
}

// Admin-only: includes inactive categories. Platform categories only — an
// outlet's own store categories are its business, not the catalogue's.
export async function getAllCategories() {
  await requirePermission("category", "read");
  return prisma.category.findMany({
    where: { ownerOutletId: null },
    include: {
      parent: true,
      children: true,
      _count: { select: { products: true } },
    },
    orderBy: { sortOrder: "asc" },
  });
}

export async function getCategoryBySlug(slug: string) {
  return prisma.category.findUnique({
    where: { slug },
    include: {
      children: { where: { isActive: true }, orderBy: { sortOrder: "asc" } },
      parent: true,
    },
  });
}

export async function createCategory(data: {
  name: string;
  slug: string;
  description?: string;
  image?: string;
  icon?: string;
  parentId?: string;
  sortOrder?: number;
  seoTitle?: string;
  seoDescription?: string;
}) {
  await requirePermission("category", "create");
  const fields = guardInput(createCategorySchema, data ?? {});
  const category = await prisma.category.create({ data: fields });

  await createAuditLog({
    action: "CREATED",
    resource: "category",
    resourceId: category.id,
    newData: { name: category.name, slug: category.slug },
  });

  invalidateCategories();
  return category;
}

export async function updateCategory(
  id: string,
  data: {
    name?: string;
    slug?: string;
    description?: string;
    image?: string;
    icon?: string;
    parentId?: string | null;
    sortOrder?: number;
    isActive?: boolean;
    seoTitle?: string;
    seoDescription?: string;
  }
) {
  await requirePermission("category", "update");
  const categoryId = guardInput(idSchema, id);
  const fields = guardInput(updateCategorySchema, data ?? {});
  const category = await prisma.category.update({
    where: { id: categoryId },
    data: fields,
  });

  await createAuditLog({
    action: "UPDATED",
    resource: "category",
    resourceId: category.id,
    newData: {
      name: category.name,
      slug: category.slug,
      isActive: category.isActive,
    },
  });

  invalidateCategories();
  return category;
}

export async function deleteCategory(id: string) {
  await requirePermission("category", "delete");
  const categoryId = guardInput(idSchema, id);
  const [hasChildren, hasProducts] = await Promise.all([
    prisma.category.count({ where: { parentId: categoryId } }),
    prisma.productCategory.count({ where: { categoryId } }),
  ]);

  if (hasChildren > 0) throw new UserError("Cannot delete category with subcategories");
  if (hasProducts > 0) throw new UserError("Cannot delete category with products");

  const category = await prisma.category.delete({ where: { id: categoryId } });

  await createAuditLog({
    action: "DELETED",
    resource: "category",
    resourceId: categoryId,
    oldData: { name: category.name, slug: category.slug },
  });

  invalidateCategories();
}
