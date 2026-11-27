"use server";

import { publicError } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guard";
import { recordAudit as createAuditLog } from "@/lib/audit";
import { invalidateContent } from "@/lib/cache/invalidate";
import { getCachedHomeContent } from "@/lib/data/catalogue";
import { parseOrError } from "@/lib/validation";
import { homeContentSchema, mergeHomeContent } from "@/lib/home-content";

const BLOCK_TYPE = "HOME_PAGE";
const BLOCK_PAGE = "home-settings";
/** The editor's unsaved copy, which the preview frame renders (`/?preview=1`). */
const DRAFT_PAGE = "home-draft";

/** Public — the storefront home page reads this. Not guarded. */
export async function getHomeContent() {
  return mergeHomeContent(await getCachedHomeContent());
}

/** One HOME_PAGE block per `page`; returns the id it had, if any. */
async function upsertBlock(page: string, content: object) {
  const existing = await prisma.contentBlock.findFirst({
    where: { type: BLOCK_TYPE, page },
    select: { id: true },
  });
  if (existing) {
    await prisma.contentBlock.update({ where: { id: existing.id }, data: { content } });
  } else {
    await prisma.contentBlock.create({
      data: { type: BLOCK_TYPE, page, title: page === BLOCK_PAGE ? "Home page" : "Home page (preview)", content },
    });
  }
  return existing?.id;
}

export async function saveHomeContent(data: unknown) {
  try {
    await requirePermission("content", "update");
    const parsed = parseOrError(homeContentSchema, data ?? {});
    if (!parsed.success) return { success: false, error: parsed.error };

    const id = await upsertBlock(BLOCK_PAGE, parsed.data);

    await createAuditLog({
      action: "UPDATED",
      resource: "content",
      resourceId: id ?? BLOCK_TYPE,
      newData: { homePage: true },
    });

    invalidateContent();
    return { success: true };
  } catch (error) {
    return { success: false, error: publicError(error) };
  }
}

/**
 * The editor's live preview: stores the unsaved copy for the preview frame.
 * Visitors never see it. ponytail: one draft shared by every editor; two
 * people editing at once see each other's preview until one saves.
 */
export async function saveHomeDraft(data: unknown) {
  try {
    await requirePermission("content", "update");
    const parsed = parseOrError(homeContentSchema, data ?? {});
    if (!parsed.success) return { success: false, error: parsed.error };
    await upsertBlock(DRAFT_PAGE, parsed.data);
    return { success: true };
  } catch (error) {
    return { success: false, error: publicError(error) };
  }
}

/** What the preview frame renders. Editors only. */
export async function getHomeDraftContent() {
  await requirePermission("content", "update");
  const draft = await prisma.contentBlock.findFirst({
    where: { type: BLOCK_TYPE, page: DRAFT_PAGE },
    select: { content: true },
  });
  return mergeHomeContent(draft?.content ?? (await getCachedHomeContent()));
}
