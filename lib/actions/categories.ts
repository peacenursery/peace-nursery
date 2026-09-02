"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";

export async function getCategories() {
  return prisma.category.findMany({
    where: { isActive: true, parentId: null },
    include: {
      children: {
        where: { isActive: true },
        orderBy: { sortOrder: "asc" },
        include: {
          children: {
            where: { isActive: true },
            orderBy: { sortOrder: "asc" },
          },
        },
      },
      _count: { select: { products: true } },
    },
    orderBy: { sortOrder: "asc" },
  });
}

export async function getAllCategories() {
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
  const category = await prisma.category.create({ data });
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
  const category = await prisma.category.update({ where: { id }, data });
  revalidatePath("/admin/categories");
  revalidatePath("/shop");
  return category;
}

export async function deleteCategory(id: string) {
  const hasChildren = await prisma.category.count({ where: { parentId: id } });
  const hasProducts = await prisma.productCategory.count({ where: { categoryId: id } });

  if (hasChildren > 0) throw new Error("Cannot delete category with subcategories");
  if (hasProducts > 0) throw new Error("Cannot delete category with products");

  await prisma.category.delete({ where: { id } });
  revalidatePath("/admin/categories");
  revalidatePath("/shop");
}
