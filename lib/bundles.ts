import "server-only";
import { prisma } from "@/lib/prisma";
import { sellableStock } from "@/lib/outlet-products";
import { UserError } from "@/lib/user-error";

/**
 * Bundles.
 *
 * A bundle is a variant that holds no stock of its own. What it can sell is
 * decided by its scarcest component: a set of a plant, a pot and some soil
 * with 3 plants, 10 pots and 5 bags of soil can make 3 sets, not 18.
 */

/**
 * How many of this bundle could be assembled right now, optionally at one
 * outlet.
 *
 * Returns 0 for a bundle with no components — an empty bundle is a
 * configuration mistake, and selling infinitely many of nothing is worse
 * than selling none.
 */
export async function bundleAvailability(
  bundleVariantId: string,
  outletId?: string
): Promise<number> {
  const components = await prisma.bundleComponent.findMany({
    where: { bundleVariantId },
    select: { componentVariantId: true, quantity: true },
  });
  if (components.length === 0) return 0;

  const stock = await prisma.inventory.groupBy({
    by: ["variantId"],
    where: {
      variantId: { in: components.map((c) => c.componentVariantId) },
      ...sellableStock(),
      ...(outletId ? { outletId } : {}),
    },
    _sum: { available: true },
  });

  const availableByVariant = new Map(
    stock.map((s) => [s.variantId, s._sum.available ?? 0])
  );

  let buildable = Infinity;
  for (const component of components) {
    if (component.quantity <= 0) continue; // nonsense row, ignore rather than divide by zero
    const have = availableByVariant.get(component.componentVariantId) ?? 0;
    buildable = Math.min(buildable, Math.floor(have / component.quantity));
    if (buildable === 0) break;
  }

  return Number.isFinite(buildable) ? buildable : 0;
}

export interface BundleComponentView {
  componentVariantId: string;
  quantity: number;
  name: string;
  sku: string;
  available: number;
}

/** What's in a bundle, and how much of each is in stock. For admin screens. */
export async function getBundleComponents(
  bundleVariantId: string
): Promise<BundleComponentView[]> {
  const components = await prisma.bundleComponent.findMany({
    where: { bundleVariantId },
    include: {
      componentVariant: {
        select: {
          id: true,
          name: true,
          sku: true,
          product: { select: { name: true } },
          inventory: { select: { available: true } },
        },
      },
    },
  });

  return components.map((c) => ({
    componentVariantId: c.componentVariantId,
    quantity: c.quantity,
    name: `${c.componentVariant.product.name} — ${c.componentVariant.name}`,
    sku: c.componentVariant.sku,
    available: c.componentVariant.inventory.reduce(
      (sum, i) => sum + i.available,
      0
    ),
  }));
}

/**
 * Add or update a component of a bundle.
 *
 * Refuses to nest bundles and refuses to make a bundle contain itself. Both
 * would turn availability into a recursive walk on the product-page path,
 * and self-containment would recurse forever.
 */
export async function setBundleComponent(
  bundleVariantId: string,
  componentVariantId: string,
  quantity: number
): Promise<void> {
  if (bundleVariantId === componentVariantId) {
    throw new UserError("A bundle cannot contain itself");
  }
  if (!Number.isFinite(quantity) || quantity < 1) {
    throw new UserError("A component quantity must be at least 1");
  }

  const component = await prisma.productVariant.findUnique({
    where: { id: componentVariantId },
    select: { id: true, isBundle: true },
  });
  if (!component) throw new UserError("Component variant not found");
  if (component.isBundle) {
    throw new UserError("A bundle cannot contain another bundle");
  }

  await prisma.$transaction([
    prisma.bundleComponent.upsert({
      where: {
        bundleVariantId_componentVariantId: {
          bundleVariantId,
          componentVariantId,
        },
      },
      update: { quantity: Math.round(quantity) },
      create: {
        bundleVariantId,
        componentVariantId,
        quantity: Math.round(quantity),
      },
    }),
    // A variant with components IS a bundle. Keeping the flag in step here
    // means nothing has to remember to set it separately.
    prisma.productVariant.update({
      where: { id: bundleVariantId },
      data: { isBundle: true },
    }),
  ]);
}

export async function removeBundleComponent(
  bundleVariantId: string,
  componentVariantId: string
): Promise<void> {
  await prisma.bundleComponent.deleteMany({
    where: { bundleVariantId, componentVariantId },
  });

  // A bundle with nothing left in it is no longer a bundle; it is an ordinary
  // variant again, and should go back to using its own inventory.
  const remaining = await prisma.bundleComponent.count({
    where: { bundleVariantId },
  });
  if (remaining === 0) {
    await prisma.productVariant.update({
      where: { id: bundleVariantId },
      data: { isBundle: false },
    });
  }
}
