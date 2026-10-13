"use server";

import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guard";
import { createAuditLog } from "@/lib/actions/audit";
import { invalidateContent } from "@/lib/cache/invalidate";
import { getCachedHomeContent } from "@/lib/data/catalogue";
import { parseOrError } from "@/lib/validation";
import { homeContentSchema, mergeHomeContent } from "@/lib/home-content";

const BLOCK_TYPE = "HOME_PAGE";
const BLOCK_PAGE = "home-settings";

/** Public — the storefront home page reads this. Not guarded. */
export async function getHomeContent() {
  return mergeHomeContent(await getCachedHomeContent());
}

export async function saveHomeContent(data: unknown) {
  try {
    await requirePermission("content", "update");
    const parsed = parseOrError(homeContentSchema, data ?? {});
    if (!parsed.success) return { success: false, error: parsed.error };

    const existing = await prisma.contentBlock.findFirst({
      where: { type: BLOCK_TYPE, page: BLOCK_PAGE },
      select: { id: true },
    });
    if (existing) {
      await prisma.contentBlock.update({
        where: { id: existing.id },
        data: { content: parsed.data as object },
      });
    } else {
      await prisma.contentBlock.create({
        data: {
          type: BLOCK_TYPE,
          page: BLOCK_PAGE,
          title: "Home page",
          content: parsed.data as object,
        },
      });
    }

    await createAuditLog({
      action: "UPDATED",
      resource: "content",
      resourceId: existing?.id ?? BLOCK_TYPE,
      newData: { homePage: true },
    });

    invalidateContent();
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}
