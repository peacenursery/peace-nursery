"use server";

import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guard";
import { recordAudit as createAuditLog } from "@/lib/audit";
import { invalidateSearchDiscovery } from "@/lib/cache/invalidate";
import { parseOrThrow } from "@/lib/validation";
import { saveSearchDiscoverySchema } from "@/lib/validation/catalog";
import { SOLD_ONLINE } from "@/lib/constants";

/**
 * The "Popular choices" (categories) and "Our picks" (products) shown in the
 * search panel before anyone types.
 *
 * Curation lives in a single ContentBlock — type SEARCH_DISCOVERY, page
 * "search" — whose `content` JSON is `{ categorySlugs, productSlugs }`. When
 * that block is missing or a list is empty the section falls back to the
 * automatic pick (categories that hold products; products flagged featured),
 * so the panel is never blank.
 */
const BLOCK_TYPE = "SEARCH_DISCOVERY";
const BLOCK_PAGE = "search";

type DiscoveryContent = { categorySlugs: string[]; productSlugs: string[] };

const PRODUCT_SELECT = {
  id: true,
  name: true,
  slug: true,
  shortDescription: true,
  variants: {
    select: { price: true },
    orderBy: { price: "asc" as const },
    take: 1,
  },
  media: {
    where: { isPrimary: true },
    select: { url: true },
    take: 1,
  },
};

type ProductRow = {
  id: string;
  name: string;
  slug: string;
  shortDescription: string | null;
  variants: { price: unknown }[];
  media: { url: string }[];
};

function toResult(p: ProductRow) {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    price: p.variants[0] ? Number(p.variants[0].price) : null,
    image: p.media[0]?.url ?? null,
    shortDescription: p.shortDescription,
  };
}

function readContent(value: unknown): DiscoveryContent {
  const c = (value ?? {}) as Partial<DiscoveryContent>;
  return {
    categorySlugs: Array.isArray(c.categorySlugs) ? c.categorySlugs : [],
    productSlugs: Array.isArray(c.productSlugs) ? c.productSlugs : [],
  };
}

/** Reorder `rows` to match `order`, dropping anything not in `rows`. */
function inOrder<T extends { slug: string }>(rows: T[], order: string[]): T[] {
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  return order.map((s) => bySlug.get(s)).filter((r): r is T => Boolean(r));
}

/** Public — backs /api/search?discover. Not guarded. */
export async function getSearchDiscovery() {
  const block = await prisma.contentBlock.findFirst({
    where: { type: BLOCK_TYPE, page: BLOCK_PAGE, isActive: true },
  });
  const picked = block ? readContent(block.content) : { categorySlugs: [], productSlugs: [] };

  let categories: { id: string; name: string; slug: string }[] = [];
  if (picked.categorySlugs.length > 0) {
    const rows = await prisma.category.findMany({
      where: { slug: { in: picked.categorySlugs }, isActive: true, ownerOutletId: null },
      select: { id: true, name: true, slug: true },
    });
    categories = inOrder(rows, picked.categorySlugs);
  }
  if (categories.length === 0) {
    categories = await prisma.category.findMany({
      where: { isActive: true, ownerOutletId: null, products: { some: {} } },
      select: { id: true, name: true, slug: true },
      orderBy: { sortOrder: "asc" },
      take: 4,
    });
  }

  let products: ReturnType<typeof toResult>[] = [];
  if (picked.productSlugs.length > 0) {
    const rows = await prisma.product.findMany({
      where: { slug: { in: picked.productSlugs }, ...SOLD_ONLINE },
      select: PRODUCT_SELECT,
    });
    products = inOrder(rows.map(toResult), picked.productSlugs);
  }
  if (products.length === 0) {
    const rows = await prisma.product.findMany({
      where: { ...SOLD_ONLINE, isFeatured: true },
      select: PRODUCT_SELECT,
      take: 3,
      orderBy: { name: "asc" },
    });
    products = rows.map(toResult);
  }

  return { categories, products: products.slice(0, 6) };
}

/** Admin — the current selection plus everything selectable. */
export async function getSearchDiscoveryConfig() {
  await requirePermission("content", "read");

  const [block, allCategories, allProducts] = await Promise.all([
    prisma.contentBlock.findFirst({
      where: { type: BLOCK_TYPE, page: BLOCK_PAGE },
    }),
    prisma.category.findMany({
      where: { isActive: true, ownerOutletId: null },
      select: { id: true, name: true, slug: true, _count: { select: { products: { where: { product: SOLD_ONLINE } } } } },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.product.findMany({
      where: { ...SOLD_ONLINE },
      select: { ...PRODUCT_SELECT, isFeatured: true },
      orderBy: { name: "asc" },
    }),
  ]);

  return {
    selected: block ? readContent(block.content) : { categorySlugs: [], productSlugs: [] },
    isActive: block?.isActive ?? true,
    allCategories,
    // Photo and price too, for the admin's preview of the panel.
    allProducts: allProducts.map((p) => ({ ...toResult(p), isFeatured: p.isFeatured })),
  };
}

export async function saveSearchDiscovery(input: {
  categorySlugs: string[];
  productSlugs: string[];
  isActive: boolean;
}) {
  await requirePermission("content", "update");

  const fields = parseOrThrow(saveSearchDiscoverySchema, input ?? {});
  const categorySlugs = Array.from(new Set(fields.categorySlugs)).slice(0, 8);
  const productSlugs = Array.from(new Set(fields.productSlugs)).slice(0, 12);
  const content = { categorySlugs, productSlugs } satisfies DiscoveryContent;

  const existing = await prisma.contentBlock.findFirst({
    where: { type: BLOCK_TYPE, page: BLOCK_PAGE },
  });

  const block = existing
    ? await prisma.contentBlock.update({
        where: { id: existing.id },
        data: { content, isActive: fields.isActive },
      })
    : await prisma.contentBlock.create({
        data: {
          type: BLOCK_TYPE,
          page: BLOCK_PAGE,
          title: "Search discovery",
          subtitle: "Popular choices and Our picks in the search panel",
          content,
          isActive: fields.isActive,
        },
      });

  await createAuditLog({
    action: existing ? "UPDATED" : "CREATED",
    resource: "content",
    resourceId: block.id,
    newData: { categorySlugs, productSlugs, isActive: fields.isActive },
  });

  invalidateSearchDiscovery();
  return { success: true };
}
