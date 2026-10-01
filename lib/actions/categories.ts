"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath, updateTag } from "next/cache";
import { requirePermission } from "@/lib/auth-guard";
import { createAuditLog } from "@/lib/actions/audit";
import { CACHE_TAGS, getCachedCategories } from "@/lib/data/catalogue";

// getCategories (active only) and getCategoryBySlug back the public shop
// nav/pages — deliberately NOT guarded.
export async function getCategories() {
  // The nav renders this on every page, and it is identical for every visitor,
  // so it comes from the shared data cache — see lib/data/catalogue.ts. The
  // admin mutations below expire the tag.
  return getCachedCategories();
}

// Admin-only: includes inactive categories.
export async function getAllCategories() {
  await requirePermission("category", "read");
  return prisma.category.findMany({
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
  const category = await prisma.category.create({ data });

  await createAuditLog({
    action: "CREATED",
    resource: "category",
    resourceId: category.id,
    newData: { name: category.name, slug: category.slug },
  });

  updateTag(CACHE_TAGS.categories);
  revalidatePath("/admin/categories");
  revalidatePath("/shop");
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
  const category = await prisma.category.update({ where: { id }, data });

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

  updateTag(CACHE_TAGS.categories);
  revalidatePath("/admin/categories");
  revalidatePath("/shop");
  return category;
}

export async function deleteCategory(id: string) {
  await requirePermission("category", "delete");
  const [hasChildren, hasProducts] = await Promise.all([
    prisma.category.count({ where: { parentId: id } }),
    prisma.productCategory.count({ where: { categoryId: id } }),
  ]);

  if (hasChildren > 0) throw new Error("Cannot delete category with subcategories");
  if (hasProducts > 0) throw new Error("Cannot delete category with products");

  const category = await prisma.category.delete({ where: { id } });

  await createAuditLog({
    action: "DELETED",
    resource: "category",
    resourceId: id,
    oldData: { name: category.name, slug: category.slug },
  });

  updateTag(CACHE_TAGS.categories);
  revalidatePath("/admin/categories");
  revalidatePath("/shop");
}
