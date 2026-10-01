"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath, updateTag } from "next/cache";
import { requirePermission } from "@/lib/auth-guard";
import { CACHE_TAGS, getCachedContentBlocks } from "@/lib/data/catalogue";

// getContentBlocks (active, in-window blocks for a given public page) backs
// the customer-facing site — deliberately NOT guarded.
//
// Served from the shared data cache: the same banners go to every visitor, and
// this ran on each home and shop render. The mutations below expire the tag.
export async function getContentBlocks(page = "home") {
  return getCachedContentBlocks(page);
}

// Admin-only: every block on every page, including inactive/scheduled ones.
export async function getAllContentBlocks() {
  await requirePermission("content", "read");
  return prisma.contentBlock.findMany({
    orderBy: [{ page: "asc" }, { sortOrder: "asc" }],
  });
}

export async function createContentBlock(data: {
  type: string;
  title: string;
  subtitle?: string;
  content?: Record<string, unknown>;
  image?: string;
  link?: string;
  page?: string;
  sortOrder?: number;
}) {
  try {
    await requirePermission("content", "update");
    const block = await prisma.contentBlock.create({
      data: {
        type: data.type,
        title: data.title,
        subtitle: data.subtitle,
        content: (data.content ?? {}) as object,
        image: data.image,
        link: data.link,
        page: data.page ?? "home",
        sortOrder: data.sortOrder ?? 0,
      },
    });

    updateTag(CACHE_TAGS.content);
    revalidatePath("/admin/content");
    revalidatePath("/");
    return { success: true, block };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function updateContentBlock(
  id: string,
  data: {
    type?: string;
    title?: string;
    subtitle?: string;
    content?: Record<string, unknown>;
    image?: string;
    link?: string;
    page?: string;
    sortOrder?: number;
    isActive?: boolean;
    startDate?: Date;
    endDate?: Date;
  }
) {
  try {
    await requirePermission("content", "update");
    const { content, ...rest } = data;
    const block = await prisma.contentBlock.update({
      where: { id },
      data: {
        ...rest,
        ...(content !== undefined ? { content: content as object } : {}),
      },
    });

    updateTag(CACHE_TAGS.content);
    revalidatePath("/admin/content");
    revalidatePath("/");
    return { success: true, block };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function deleteContentBlock(id: string) {
  try {
    await requirePermission("content", "update");
    await prisma.contentBlock.delete({ where: { id } });

    updateTag(CACHE_TAGS.content);
    revalidatePath("/admin/content");
    revalidatePath("/");
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function toggleContentBlock(id: string) {
  try {
    await requirePermission("content", "update");
    const block = await prisma.contentBlock.findUnique({ where: { id } });
    if (!block) throw new Error("Content block not found");

    const updated = await prisma.contentBlock.update({
      where: { id },
      data: { isActive: !block.isActive },
    });

    updateTag(CACHE_TAGS.content);
    revalidatePath("/admin/content");
    revalidatePath("/");
    return { success: true, block: updated };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}
