"use server";

import { publicError } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guard";
import { recordAudit } from "@/lib/audit";
import { invalidateContent } from "@/lib/cache/invalidate";
import { getCachedContentBlocks } from "@/lib/data/catalogue";
import { idSchema, parseOrError } from "@/lib/validation";
import {
  createContentBlockSchema,
  updateContentBlockSchema,
} from "@/lib/validation/catalog";
import { UserError } from "@/lib/user-error";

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
    const parsed = parseOrError(createContentBlockSchema, data ?? {});
    if (!parsed.success) return { success: false, error: parsed.error };
    const fields = parsed.data;

    const block = await prisma.contentBlock.create({
      data: {
        type: fields.type,
        title: fields.title,
        subtitle: fields.subtitle ?? undefined,
        content: (fields.content ?? {}) as object,
        image: fields.image ?? undefined,
        link: fields.link ?? undefined,
        page: fields.page ?? "home",
        sortOrder: fields.sortOrder ?? 0,
      },
    });

    await recordAudit({ action: "CREATED", resource: "home_page_block", resourceId: block.id, newData: { name: block.title } });
    invalidateContent();
    return { success: true, block };
  } catch (error) {
    return { success: false, error: publicError(error) };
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
    const blockId = parseOrError(idSchema, id);
    if (!blockId.success) return { success: false, error: blockId.error };
    const parsed = parseOrError(updateContentBlockSchema, data ?? {});
    if (!parsed.success) return { success: false, error: parsed.error };

    const { content, ...rest } = parsed.data;
    const block = await prisma.contentBlock.update({
      where: { id: blockId.data },
      data: {
        ...rest,
        ...(content !== undefined ? { content: content as object } : {}),
      },
    });

    await recordAudit({ action: "UPDATED", resource: "home_page_block", resourceId: block.id, newData: { name: block.title } });
    invalidateContent();
    return { success: true, block };
  } catch (error) {
    return { success: false, error: publicError(error) };
  }
}

export async function deleteContentBlock(id: string) {
  try {
    await requirePermission("content", "update");
    const blockId = parseOrError(idSchema, id);
    if (!blockId.success) return { success: false, error: blockId.error };

    const gone = await prisma.contentBlock.delete({ where: { id: blockId.data } });
    await recordAudit({ action: "DELETED", resource: "home_page_block", resourceId: gone.id, oldData: { name: gone.title } });

    invalidateContent();
    return { success: true };
  } catch (error) {
    return { success: false, error: publicError(error) };
  }
}

export async function toggleContentBlock(id: string) {
  try {
    await requirePermission("content", "update");
    const blockId = parseOrError(idSchema, id);
    if (!blockId.success) return { success: false, error: blockId.error };

    const block = await prisma.contentBlock.findUnique({
      where: { id: blockId.data },
    });
    if (!block) throw new UserError("Content block not found");

    const updated = await prisma.contentBlock.update({
      where: { id: blockId.data },
      data: { isActive: !block.isActive },
    });
    await recordAudit({ action: updated.isActive ? "SHOWN" : "HIDDEN", resource: "home_page_block", resourceId: block.id });

    invalidateContent();
    return { success: true, block: updated };
  } catch (error) {
    return { success: false, error: publicError(error) };
  }
}
