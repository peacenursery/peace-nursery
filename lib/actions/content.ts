"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";

export async function getContentBlocks(page = "home") {
  const now = new Date();

  return prisma.contentBlock.findMany({
    where: {
      page,
      isActive: true,
      OR: [
        { startDate: null, endDate: null },
        { startDate: { lte: now }, endDate: null },
        { startDate: null, endDate: { gte: now } },
        { startDate: { lte: now }, endDate: { gte: now } },
      ],
    },
    orderBy: { sortOrder: "asc" },
  });
}

export async function getAllContentBlocks() {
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
    const { content, ...rest } = data;
    const block = await prisma.contentBlock.update({
      where: { id },
      data: {
        ...rest,
        ...(content !== undefined ? { content: content as object } : {}),
      },
    });

    revalidatePath("/admin/content");
    revalidatePath("/");
    return { success: true, block };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function deleteContentBlock(id: string) {
  try {
    await prisma.contentBlock.delete({ where: { id } });

    revalidatePath("/admin/content");
    revalidatePath("/");
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function toggleContentBlock(id: string) {
  try {
    const block = await prisma.contentBlock.findUnique({ where: { id } });
    if (!block) throw new Error("Content block not found");

    const updated = await prisma.contentBlock.update({
      where: { id },
      data: { isActive: !block.isActive },
    });

    revalidatePath("/admin/content");
    revalidatePath("/");
    return { success: true, block: updated };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}
