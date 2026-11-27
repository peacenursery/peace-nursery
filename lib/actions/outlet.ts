"use server";

import { committedStock, logStock, STOCK_MOVE_KINDS } from "@/lib/stock-ledger";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { requireOutlet } from "@/lib/outlet-guard";
import { recordAudit } from "@/lib/audit";
import { sendOrderUpdate } from "@/lib/order-updates";
import { notifyStaff } from "@/lib/notify";
import { rateLimit, userKey } from "@/lib/rate-limit";
import { parseCsv } from "@/lib/csv";
import { recordProductChange } from "@/lib/product-history";
import { invalidateLocations, invalidateProducts } from "@/lib/cache/invalidate";
import {
  emailSchema,
  idSchema,
  moneySchema,
  optionalTextSchema,
  pincodeSchema,
  stripNullBytes,
  textSchema,
} from "@/lib/validation";
import { guardInput } from "@/lib/validation/request-guard";
import { rerouteOutletOffers } from "@/lib/deliveries";
import { formatINR, toPaise } from "@/lib/commerce/money";
import {
  ASSIGNABLE_OUTLET_ROLES,
  CHANGE_REQUEST_KINDS,
  DELIVERY_STATUSES as S,
  MAX_COMMISSION_PERCENT,
  MIN_OFFERED_COMMISSION_PERCENT,
  SITE_URL,
} from "@/lib/constants";
import {
  applyOutletProductContent,
  catalogueImageUrl,
  categoryLinks,
  productContentSchema,
  type ProductContent,
} from "@/lib/outlet-products";

/**
 * The outlet panel's writes (docs/MARKETPLACE_PLAN.md §9.3).
 *
 * Every action takes the outlet's slug first and calls requireOutlet, which
 * resolves it through the caller's own membership. Any other id in the
 * request (a product, a variant, an area, a member) is then only ever looked
 * up together with that outlet's id, so it cannot reach another outlet's
 * rows (PRD §16).
 */

function refresh(slug: string) {
  revalidatePath(`/outlet/${slug}`, "layout");
}

const slugify = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

const suffix = () => randomBytes(3).toString("hex");

/** Something waits on the approvals queue: tell whoever can decide it. */
async function askForReview(permission: string, title: string, message: string, actorId: string) {
  // Every edit asks again, so a busy (or hostile) account could flood the
  // staff inbox and their phones: past 30 an hour the change still saves and
  // shows on /admin/approvals, it just doesn't ping anyone.
  if (!rateLimit(`askForReview:${userKey(actorId)}`, 30, 60 * 60_000)) return;
  await notifyStaff(
    permission,
    { type: "APPROVAL", title, message, link: "/admin/approvals", actions: [{ label: "Review", href: "/admin/approvals" }] },
    actorId
  );
}

const urlList = z.array(catalogueImageUrl).max(8, "At most 8 photos");

// ─── Applying ───────────────────────────────────

const applySchema = z
  .object({
    name: textSchema(120, "Nursery name"),
    legalName: optionalTextSchema(200).optional(),
    phone: textSchema(20, "Phone"),
    email: emailSchema,
    gstin: optionalTextSchema(20).optional(),
    addressLine1: textSchema(200, "Address"),
    city: textSchema(100, "City"),
    state: textSchema(100, "State"),
    pincode: pincodeSchema,
    about: optionalTextSchema(2_000).optional(),
  })
  .strip();

/**
 * A nursery asks to join. Creates the outlet as APPLIED with the applicant
 * as its owner; it stays invisible to customers until the platform approves
 * it and it has a delivery area (§10).
 */
export async function applyForOutlet(input: z.input<typeof applySchema>) {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized: sign-in required");
  const userId = session.user.id;
  const fields = guardInput(applySchema, input ?? {});

  if (!rateLimit(`applyOutlet:${userKey(userId)}`, 3, 60 * 60 * 1000)) {
    throw new Error("Too many applications — please try again later");
  }
  const pending = await prisma.membership.count({
    where: { userId, role: { slug: "OUTLET_OWNER" }, outlet: { status: "APPLIED" } },
  });
  if (pending > 0) throw new Error("You already have an application waiting for review");

  const owner = await prisma.role.findUniqueOrThrow({ where: { slug: "OUTLET_OWNER" } });
  const base = slugify(fields.name) || "nursery";
  const slug = (await prisma.outlet.findUnique({ where: { slug: base } }))
    ? `${base}-${suffix()}`
    : base;

  const outlet = await prisma.outlet.create({
    data: {
      ...fields,
      slug,
      type: "PARTNER",
      status: "APPLIED",
      memberships: { create: { userId, roleId: owner.id } },
    },
  });

  await recordAudit({
    action: "CREATED",
    resource: "outlet",
    resourceId: outlet.id,
    newData: { name: outlet.name, status: "APPLIED", via: "application" },
  });
  await askForReview(
    "outlet:update",
    `${outlet.name} applied to sell`,
    `A nursery in ${fields.city}, ${fields.state} wants to join. Check its details before it goes live.`,
    userId
  );
  invalidateLocations();
  return { slug: outlet.slug };
}

// ─── Store profile ──────────────────────────────

const profileSchema = z
  .object({
    name: textSchema(120, "Name"),
    legalName: optionalTextSchema(200).optional(),
    phone: optionalTextSchema(20).optional(),
    email: optionalTextSchema(200).optional(),
    gstin: optionalTextSchema(20).optional(),
    about: optionalTextSchema(2_000).optional(),
    openHour: z.number().int().min(0).max(23),
    closeHour: z.number().int().min(1).max(24),
    prepDays: z.number().int().min(0).max(14),
    logo: catalogueImageUrl.nullable().optional(),
    banner: catalogueImageUrl.nullable().optional(),
  })
  .strip()
  .refine((d) => d.closeHour - d.openHour >= 2, { message: "Stay open at least 2 hours a day", path: ["closeHour"] });

/**
 * What the outlet runs itself: its store page and contact details. Type,
 * status, courier reach and location are the platform's (admin Outlets).
 */
export async function updateOutletProfile(slug: string, input: z.input<typeof profileSchema>) {
  const { outlet } = await requireOutlet(slug, "outlet_profile", "update");
  const fields = guardInput(profileSchema, input ?? {});

  const before = await prisma.outlet.findUniqueOrThrow({ where: { id: outlet.id } });
  await prisma.outlet.update({ where: { id: outlet.id }, data: fields });

  await recordAudit({
    action: "UPDATED",
    resource: "outlet",
    resourceId: outlet.id,
    oldData: { name: before.name, phone: before.phone, prepDays: before.prepDays },
    newData: { name: fields.name, phone: fields.phone, prepDays: fields.prepDays },
  });
  refresh(slug);
  revalidatePath(`/store/${slug}`);
  return { ok: true };
}

// ─── Own products ───────────────────────────────

const newVariantSchema = z
  .object({
    name: textSchema(120, "Size or variant name"),
    price: moneySchema,
    comparePrice: moneySchema.nullable().optional(),
    stock: z.number().int().min(0).max(100_000),
  })
  .strip();

/** The categories a product may be filed under by this outlet. */
async function checkCategories(outletId: string, content: ProductContent) {
  const platform = await prisma.category.findFirst({
    where: { id: content.platformCategoryId, ownerOutletId: null, isActive: true },
    select: { id: true },
  });
  if (!platform) throw new Error("Choose a shop category");
  if (content.outletCategoryId) {
    const own = await prisma.category.findFirst({
      where: { id: content.outletCategoryId, ownerOutletId: outletId },
      select: { id: true },
    });
    if (!own) throw new Error("That store category does not belong to this outlet");
  }
}

/**
 * Create an outlet product. It goes to the catalogue team as PENDING_REVIEW
 * and no customer sees it until they publish it (plan §10). Its price is the
 * outlet's own; its stock is held at this outlet only.
 */
const offeredCommission = z
  .number({ message: "Say what commission you offer" })
  .min(MIN_OFFERED_COMMISSION_PERCENT, `At least ${MIN_OFFERED_COMMISSION_PERCENT}%`)
  .max(MAX_COMMISSION_PERCENT, `At most ${MAX_COMMISSION_PERCENT}%`)
  .multipleOf(0.01);

export async function createOutletProduct(
  slug: string,
  input: z.input<typeof productContentSchema> & {
    variants: z.input<typeof newVariantSchema>[];
    /** The commission % the outlet offers Peace Nursery; a reviewer agrees or counters it. */
    commissionPercent: number;
  }
) {
  const access = await requireOutlet(slug, "outlet_product", "create");
  const content = guardInput(productContentSchema, input ?? {});
  const variants = guardInput(
    z.array(newVariantSchema).min(1, "Add at least one size").max(20),
    input?.variants
  );
  const commission = guardInput(offeredCommission, input?.commissionPercent);
  await checkCategories(access.outlet.id, content);

  const productSlug = `${access.outlet.slug}-${slugify(content.name)}-${suffix()}`;
  const product = await prisma.product.create({
    data: {
      name: content.name,
      slug: productSlug,
      shortDescription: content.shortDescription,
      description: content.description,
      careGuide: content.careGuide,
      deliveryRestriction: content.deliveryRestriction,
      kind: "OUTLET",
      ownerOutletId: access.outlet.id,
      status: "PENDING_REVIEW",
      proposedCommissionPercent: commission,
      categories: { create: categoryLinks(content) },
      media: {
        create: content.images.map((url, i) => ({ url, sortOrder: i, isPrimary: i === 0 })),
      },
      variants: {
        create: variants.map((v, i) => ({
          name: v.name,
          sku: `${access.outlet.slug.slice(0, 12)}-${suffix()}`.toUpperCase(),
          price: v.price,
          comparePrice: v.comparePrice ?? null,
          sortOrder: i,
          inventory: {
            create: {
              outletId: access.outlet.id,
              available: v.stock,
              listingStatus: "APPROVED",
              confirmedAt: new Date(),
            },
          },
        })),
      },
    },
  });

  const opening = await prisma.inventory.findMany({
    where: { outletId: access.outlet.id, variant: { productId: product.id } },
    select: { variantId: true, available: true },
  });
  await logStock(
    prisma,
    opening.map((o) => ({ outletId: access.outlet.id, variantId: o.variantId, change: o.available, kind: STOCK_MOVE_KINDS.NEW_LINE, userId: access.userId }))
  );
  await recordAudit({
    action: "CREATED",
    resource: "product",
    resourceId: product.id,
    newData: { name: product.name, outletId: access.outlet.id, status: "PENDING_REVIEW" },
  });
  await askForReview(
    "product:publish",
    `${access.outlet.name}: new product to review`,
    `${product.name} waits for review before customers can see it. Commission offered: ${commission}%.`,
    access.userId
  );
  refresh(slug);
  revalidatePath("/admin/approvals");
  return { id: product.id };
}

/**
 * Edit an outlet product's content.
 *
 * Not yet live (in review, rejected, draft): the change applies at once and
 * the product goes back to review. Live: the change becomes a request, and
 * customers keep seeing the published version until the platform approves
 * it — an outlet cannot change what a live listing says on its own (PRD §11).
 */
export async function updateOutletProduct(
  slug: string,
  productId: string,
  input: z.input<typeof productContentSchema>
) {
  const access = await requireOutlet(slug, "outlet_product", "update");
  const id = guardInput(idSchema, productId);
  const content = guardInput(productContentSchema, input ?? {});
  await checkCategories(access.outlet.id, content);

  const product = await prisma.product.findFirst({
    where: { id, ownerOutletId: access.outlet.id, kind: "OUTLET" },
    select: { id: true, status: true, slug: true },
  });
  if (!product) throw new Error("Product not found");

  if (product.status === "PUBLISHED") {
    // One open edit per product: a newer edit replaces the older one rather
    // than queueing two conflicting versions for the reviewer.
    await prisma.$transaction([
      prisma.changeRequest.deleteMany({
        where: {
          outletId: access.outlet.id,
          kind: CHANGE_REQUEST_KINDS.OUTLET_PRODUCT_EDIT,
          targetId: product.id,
          status: "PENDING",
        },
      }),
      prisma.changeRequest.create({
        data: {
          outletId: access.outlet.id,
          kind: CHANGE_REQUEST_KINDS.OUTLET_PRODUCT_EDIT,
          targetId: product.id,
          payload: content,
          requestedBy: access.userId,
        },
      }),
    ]);
    await askForReview(
      "product:publish",
      `${access.outlet.name} wants to change ${content.name}`,
      "Customers keep seeing the live version until the change is approved.",
      access.userId
    );
    refresh(slug);
    revalidatePath("/admin/approvals");
    return { pendingReview: true };
  }

  await applyOutletProductContent(product.id, content);
  await prisma.product.update({
    where: { id: product.id },
    data: { status: "PENDING_REVIEW", reviewNote: null },
  });
  await recordAudit({
    action: "UPDATED",
    resource: "product",
    resourceId: product.id,
    newData: { name: content.name, status: "PENDING_REVIEW" },
  });
  await askForReview(
    "product:publish",
    `${access.outlet.name}: ${content.name} is back for review`,
    "Edited before it went live. It waits for review again.",
    access.userId
  );
  refresh(slug);
  revalidatePath("/admin/approvals");
  return { pendingReview: true };
}

const priceSchema = z
  .object({
    variantId: idSchema,
    price: moneySchema,
    comparePrice: moneySchema.nullable().optional(),
  })
  .strip();

/**
 * Change the price of one of the outlet's own products. Applies at once —
 * the price is the outlet's to set (D3) — and is audit-logged. Platform
 * products are priced by the platform and cannot be reached from here.
 */
export async function setOutletProductPrice(
  slug: string,
  input: z.input<typeof priceSchema>
) {
  const access = await requireOutlet(slug, "outlet_product", "update");
  const fields = guardInput(priceSchema, input ?? {});

  const variant = await prisma.productVariant.findFirst({
    where: {
      id: fields.variantId,
      product: { ownerOutletId: access.outlet.id, kind: "OUTLET" },
    },
    select: { id: true, price: true, comparePrice: true, productId: true, product: { select: { slug: true } } },
  });
  if (!variant) throw new Error("Variant not found");

  await prisma.productVariant.update({
    where: { id: variant.id },
    data: { price: fields.price, comparePrice: fields.comparePrice ?? null },
  });
  for (const [field, from, to] of [
    ["PRICE", Number(variant.price), fields.price],
    ["COMPARE_PRICE", variant.comparePrice == null ? null : Number(variant.comparePrice), fields.comparePrice ?? null],
  ] as const) {
    await recordProductChange({ productId: variant.productId, variantId: variant.id, field, from, to, changedBy: access.userId, source: "OUTLET" });
  }
  await recordAudit({
    action: "UPDATED",
    resource: "variant_price",
    resourceId: variant.id,
    oldData: { price: Number(variant.price) },
    newData: { price: fields.price },
  });
  invalidateProducts(variant.product.slug);
  refresh(slug);
  return { ok: true };
}

/**
 * Offer a different commission on one of the outlet's own products. Before
 * it is live the offer simply replaces the old one (the reviewer sees it with
 * the product). Once live it becomes a request: the agreed terms stay in
 * force until a reviewer approves or counters the new offer.
 */
export async function proposeOutletCommission(slug: string, productId: string, percent: number) {
  const access = await requireOutlet(slug, "outlet_product", "update");
  const id = guardInput(idSchema, productId);
  const offer = guardInput(offeredCommission, percent);

  const product = await prisma.product.findFirst({
    where: { id, ownerOutletId: access.outlet.id, kind: "OUTLET" },
    select: { id: true, name: true, status: true, proposedCommissionPercent: true },
  });
  if (!product) throw new Error("Product not found");

  if (product.status !== "PUBLISHED") {
    await prisma.product.update({ where: { id: product.id }, data: { proposedCommissionPercent: offer } });
    refresh(slug);
    revalidatePath("/admin/approvals");
    return { pendingReview: true };
  }

  await prisma.$transaction([
    prisma.changeRequest.deleteMany({
      where: { outletId: access.outlet.id, kind: CHANGE_REQUEST_KINDS.COMMISSION, targetId: product.id, status: "PENDING" },
    }),
    prisma.changeRequest.create({
      data: {
        outletId: access.outlet.id,
        kind: CHANGE_REQUEST_KINDS.COMMISSION,
        targetId: product.id,
        payload: { percent: offer },
        requestedBy: access.userId,
      },
    }),
  ]);
  await askForReview(
    "product:publish",
    `${access.outlet.name} offers ${offer}% on ${product.name}`,
    "The current commission stays until you approve or counter the new offer.",
    access.userId
  );
  refresh(slug);
  revalidatePath("/admin/approvals");
  return { pendingReview: true };
}

/** Add a size to one of the outlet's own products, with its stock. */
export async function addOutletVariant(
  slug: string,
  productId: string,
  input: z.input<typeof newVariantSchema>
) {
  const access = await requireOutlet(slug, "outlet_product", "update");
  const id = guardInput(idSchema, productId);
  const v = guardInput(newVariantSchema, input ?? {});

  const product = await prisma.product.findFirst({
    where: { id, ownerOutletId: access.outlet.id, kind: "OUTLET" },
    select: { id: true, slug: true, name: true, status: true, _count: { select: { variants: true } } },
  });
  if (!product) throw new Error("Product not found");

  const variant = await prisma.productVariant.create({
    data: {
      productId: product.id,
      name: v.name,
      sku: `${access.outlet.slug.slice(0, 12)}-${suffix()}`.toUpperCase(),
      price: v.price,
      comparePrice: v.comparePrice ?? null,
      sortOrder: product._count.variants,
      inventory: {
        create: {
          outletId: access.outlet.id,
          available: v.stock,
          listingStatus: "APPROVED",
          confirmedAt: new Date(),
        },
      },
    },
  });
  await logStock(prisma, [
    { outletId: access.outlet.id, variantId: variant.id, change: v.stock, kind: STOCK_MOVE_KINDS.NEW_LINE, userId: access.userId },
  ]);
  await recordAudit({
    action: "CREATED",
    resource: "variant",
    resourceId: variant.id,
    newData: { productId: product.id, name: v.name, price: v.price },
  });
  // A size on a live product sells at once (like a price change), so the
  // catalogue team hears about it and can pull it from the product page.
  if (product.status === "PUBLISHED") {
    await askForReview(
      "product:publish",
      `${access.outlet.name} added a size to ${product.name}`,
      `"${v.name}" at ₹${v.price.toLocaleString("en-IN")}. It's live now; check the name and price.`,
      access.userId
    );
  }
  invalidateProducts(product.slug);
  refresh(slug);
  return { id: variant.id };
}

/** A category for grouping this outlet's own products on its store page. */
export async function createOutletCategory(slug: string, name: string) {
  const access = await requireOutlet(slug, "outlet_product", "create");
  const label = guardInput(textSchema(80, "Category name"), name);

  const category = await prisma.category.create({
    data: {
      name: label,
      slug: `${access.outlet.slug}-${slugify(label)}-${suffix()}`,
      ownerOutletId: access.outlet.id,
    },
  });
  refresh(slug);
  return { id: category.id };
}

// ─── Platform listings ──────────────────────────

const listingSchema = z
  .object({
    variantId: idSchema,
    supplyPrice: moneySchema,
    actualHeightCm: z.number().int().min(1).max(1_000).nullable().optional(),
    photos: urlList.optional(),
    available: z.number().int().min(0).max(100_000),
  })
  .strip();

/**
 * List a platform product at this outlet, or change its terms.
 *
 * A partner's listing goes to review whenever its supply price or declared
 * size changes: the catalogue team checks the plant fits the size band and
 * the price leaves a viable margin before customers can be sent it (§10).
 * Peace Nursery's own outlets list without review. Stock-only changes never
 * reopen review.
 */
export async function saveListing(slug: string, input: z.input<typeof listingSchema>) {
  const access = await requireOutlet(slug, "outlet_listing", "update");
  const fields = guardInput(listingSchema, input ?? {});

  const variant = await prisma.productVariant.findFirst({
    where: { id: fields.variantId, isActive: true, isBundle: false, product: { kind: "PLATFORM", status: "PUBLISHED" } },
    select: { id: true, name: true, product: { select: { name: true } } },
  });
  if (!variant) throw new Error("That product is not in the platform catalogue");

  const existing = await prisma.inventory.findUnique({
    where: { variantId_outletId: { variantId: variant.id, outletId: access.outlet.id } },
  });
  const termsChanged =
    !existing ||
    Number(existing.supplyPrice ?? -1) !== fields.supplyPrice ||
    (existing.actualHeightCm ?? null) !== (fields.actualHeightCm ?? null);
  const own = access.outlet.type === "OWN";
  const listingStatus = own ? "APPROVED" : termsChanged ? "PENDING" : existing!.listingStatus;

  const data = {
    supplyPrice: fields.supplyPrice,
    actualHeightCm: fields.actualHeightCm ?? null,
    listingPhotos: fields.photos ?? existing?.listingPhotos ?? [],
    available: fields.available,
    confirmedAt: new Date(),
    listingStatus,
    ...(termsChanged && !own ? { reviewNote: null, reviewedBy: null, reviewedAt: null } : {}),
  };
  // `available` here is the shelf count: what's held for orders stays held,
  // the rest is free to sell (see shelfToFree).
  const free = existing
    ? shelfToFree(fields.available, existing.reserved + ((await committedStock(access.outlet.id, [variant.id])).get(variant.id) ?? 0))
    : fields.available;
  const stockDelta = free - (existing?.available ?? 0);
  const row = await prisma.inventory.upsert({
    where: { variantId_outletId: { variantId: variant.id, outletId: access.outlet.id } },
    // The count as a difference from the one read above, so a reservation
    // landing in between isn't overwritten.
    update: { ...data, available: { increment: stockDelta } },
    create: { variantId: variant.id, outletId: access.outlet.id, ...data },
  });
  await logStock(prisma, [
    {
      outletId: access.outlet.id,
      variantId: variant.id,
      change: stockDelta,
      kind: existing ? STOCK_MOVE_KINDS.COUNT : STOCK_MOVE_KINDS.NEW_LINE,
      userId: access.userId,
    },
  ]);

  await recordAudit({
    action: existing ? "UPDATED" : "CREATED",
    resource: "listing",
    resourceId: row.id,
    oldData: existing
      ? { supplyPrice: Number(existing.supplyPrice ?? 0), listingStatus: existing.listingStatus }
      : undefined,
    newData: { supplyPrice: fields.supplyPrice, listingStatus },
  });
  if (listingStatus === "PENDING" && termsChanged) {
    await askForReview(
      "product:publish",
      `${access.outlet.name} listed ${variant.product.name} (${variant.name})`,
      `Supply price ₹${fields.supplyPrice.toLocaleString("en-IN")}${fields.actualHeightCm ? `, ${fields.actualHeightCm} cm tall` : ""}. Check the size and margin.`,
      access.userId
    );
  }
  refresh(slug);
  revalidatePath("/admin/approvals");
  return { listingStatus };
}

// ─── Stock ──────────────────────────────────────

/** A physical shelf count → what's free to sell: everything not held for an order. */
const shelfToFree = (shelf: number, held: number) => Math.max(0, shelf - held);

/**
 * Set a line from a shelf count: everything physically here, including what's
 * held for orders. Free to sell becomes the count minus what's held (never
 * below zero). Counting is confirming (PRD §5.1 rule 10), so it stamps
 * confirmedAt too. `expected` is the free-to-sell count the screen showed:
 * if that moved (an order or a counter sale meanwhile), the count may be
 * stale, so it asks for a recount instead of guessing. Returns how many held
 * units the shelf is short of, if any.
 */
export async function setOutletStock(slug: string, variantId: string, shelf: number, expected?: number) {
  const access = await requireOutlet(slug, "outlet_stock", "update");
  const id = guardInput(idSchema, variantId);
  const count = guardInput(z.number().int().min(0).max(100_000), shelf);
  const seen = expected === undefined ? undefined : guardInput(z.number().int().min(0).max(100_000), expected);
  const recount = "Orders or sales changed this while you were counting. Reload and count again.";

  const row = await prisma.inventory.findUnique({
    where: { variantId_outletId: { variantId: id, outletId: access.outlet.id } },
  });
  if (!row) throw new Error("This outlet does not stock that item");
  if (seen !== undefined && seen !== row.available) throw new Error(recount);

  const held = row.reserved + ((await committedStock(access.outlet.id, [id])).get(id) ?? 0);
  const free = shelfToFree(count, held);
  // Only if nothing moved since the read: a reservation landing in between
  // changes what's held, and the count would be applied against stale numbers.
  const won = await prisma.inventory.updateMany({
    where: { id: row.id, available: row.available, reserved: row.reserved },
    data: { available: free, confirmedAt: new Date() },
  });
  if (won.count === 0) throw new Error(recount);
  const delta = free - row.available;
  await logStock(prisma, [{ outletId: access.outlet.id, variantId: id, change: delta, kind: STOCK_MOVE_KINDS.COUNT, userId: access.userId }]);
  await recordAudit({
    action: "UPDATED",
    resource: "inventory",
    resourceId: row.id,
    oldData: { available: row.available },
    newData: { available: free, shelf: count, held, via: "outlet" },
  });
  refresh(slug);
  return { ok: true, short: Math.max(0, held - count) };
}

/** "Everything on the shelf matches the panel." Re-confirms every stock line. */
export async function confirmAllStock(slug: string) {
  const access = await requireOutlet(slug, "outlet_stock", "update");
  const { count } = await prisma.inventory.updateMany({
    where: { outletId: access.outlet.id },
    data: { confirmedAt: new Date() },
  });
  await recordAudit({
    action: "UPDATED",
    resource: "outlet_stock",
    resourceId: access.outlet.id,
    newData: { confirmedLines: count },
  });
  refresh(slug);
  return { confirmed: count };
}

// ─── Delivery ───────────────────────────────────

const areaRequestSchema = z
  .object({
    name: textSchema(120, "Area name"),
    pincodes: z
      .array(z.string())
      .max(500)
      .transform((arr) => Array.from(new Set(arr.map((p) => stripNullBytes(p).trim()).filter(Boolean))))
      .pipe(z.array(pincodeSchema)),
    radiusKm: z.number().finite().positive().max(100).nullable().optional(),
    etaDaysMin: z.number().int().min(0).max(30),
    etaDaysMax: z.number().int().min(0).max(30),
  })
  .strip()
  .refine((d) => d.etaDaysMax >= d.etaDaysMin, { message: "Delivery needs a valid day range" })
  .refine((d) => d.pincodes.length > 0 || d.radiusKm != null, {
    message: "Give the area some pincodes or a radius",
  });

/**
 * Ask to add or change a delivery area. Service areas decide which customers
 * see this outlet at all, so changes wait for the platform (PRD §2.3). A
 * radius is drawn around the outlet itself.
 */
export async function requestAreaChange(
  slug: string,
  areaId: string | null,
  input: z.input<typeof areaRequestSchema>
) {
  const access = await requireOutlet(slug, "outlet_delivery", "update");
  const fields = guardInput(areaRequestSchema, input ?? {});

  let targetId: string | null = null;
  if (areaId) {
    const area = await prisma.serviceArea.findFirst({
      where: { id: guardInput(idSchema, areaId), outletId: access.outlet.id },
      select: { id: true },
    });
    if (!area) throw new Error("Area not found");
    targetId = area.id;
  }

  const request = await prisma.changeRequest.create({
    data: {
      outletId: access.outlet.id,
      kind: CHANGE_REQUEST_KINDS.SERVICE_AREA,
      targetId,
      payload: fields,
      requestedBy: access.userId,
    },
  });
  await askForReview(
    "outlet:update",
    `${access.outlet.name}: delivery area ${targetId ? "change" : "request"}`,
    `${fields.name}${fields.radiusKm ? ` · ${fields.radiusKm} km` : ""}${fields.pincodes.length ? ` · ${fields.pincodes.length} pincodes` : ""}`,
    access.userId
  );
  refresh(slug);
  revalidatePath("/admin/approvals");
  return { requestId: request.id };
}

const feeSchema = z
  .object({
    fee: z.number().finite().min(0).max(5_000),
    freeAbove: z.number().finite().min(0).max(1_000_000).nullable(),
  })
  .strip();

/**
 * The outlet's local delivery fee and free-delivery threshold. Its own
 * economics, so no approval (plan §5): written as DELIVERY_RULEs scoped to
 * this outlet, the same engine that prices every checkout.
 */
export async function setDeliveryFees(slug: string, input: z.input<typeof feeSchema>) {
  const access = await requireOutlet(slug, "outlet_delivery", "update");
  const fields = guardInput(feeSchema, input ?? {});
  const outletId = access.outlet.id;

  const rules = await prisma.commerceRule.findMany({
    where: { type: "DELIVERY_RULE", scopes: { some: { scopeType: "OUTLET", scopeId: outletId } } },
    select: { id: true, actions: true },
  });
  const isFee = (a: unknown) => (a as { type?: string })?.type === "SET_DELIVERY_FEE";
  const isFree = (a: unknown) => (a as { type?: string })?.type === "FREE_DELIVERY";
  const feeRule = rules.find((r) => isFee(r.actions));
  const freeRule = rules.find((r) => isFree(r.actions));

  const scoped = { scopes: { create: [{ scopeType: "OUTLET", scopeId: outletId }] } };

  if (feeRule) {
    await prisma.commerceRule.update({
      where: { id: feeRule.id },
      data: { actions: { type: "SET_DELIVERY_FEE", value: fields.fee }, status: "ACTIVE" },
    });
  } else {
    await prisma.commerceRule.create({
      data: {
        name: `${access.outlet.name} delivery fee`,
        slug: `outlet-fee-${outletId}`,
        type: "DELIVERY_RULE",
        status: "ACTIVE",
        conditions: {},
        actions: { type: "SET_DELIVERY_FEE", value: fields.fee },
        priority: 100,
        visibility: "HIDDEN",
        createdBy: access.userId,
        ...scoped,
      },
    });
  }

  const freeConditions = {
    operator: "AND",
    rules: [{ field: "cart.subtotal", operator: "GREATER_THAN_OR_EQUAL", value: Math.round((fields.freeAbove ?? 0) * 100) }],
  };
  if (fields.freeAbove === null) {
    if (freeRule) {
      await prisma.commerceRule.update({ where: { id: freeRule.id }, data: { status: "PAUSED" } });
    }
  } else if (freeRule) {
    await prisma.commerceRule.update({
      where: { id: freeRule.id },
      data: { conditions: freeConditions, status: "ACTIVE" },
    });
  } else {
    await prisma.commerceRule.create({
      data: {
        name: `${access.outlet.name} free delivery`,
        slug: `outlet-free-${outletId}`,
        type: "DELIVERY_RULE",
        status: "ACTIVE",
        conditions: freeConditions,
        actions: { type: "FREE_DELIVERY", value: 0 },
        priority: 110,
        stackingStrategy: "OVERRIDE",
        visibility: "AUTO_APPLIED",
        createdBy: access.userId,
        ...scoped,
      },
    });
  }

  await recordAudit({
    action: "UPDATED",
    resource: "outlet_delivery_fee",
    resourceId: outletId,
    newData: fields,
  });
  refresh(slug);
  revalidatePath("/admin/rules", "layout");
  return { ok: true };
}

/**
 * Whether this outlet's riders take cash on delivery. Its own call, no
 * approval; COD still needs the market switched on too (lib/routing.ts).
 */
export async function setOutletCod(slug: string, enabled: boolean) {
  const access = await requireOutlet(slug, "outlet_delivery", "update");
  const codEnabled = guardInput(z.boolean(), enabled);
  await prisma.outlet.update({ where: { id: access.outlet.id }, data: { codEnabled } });
  await recordAudit({ action: "UPDATED", resource: "outlet_cod", resourceId: access.outlet.id, newData: { codEnabled } });
  invalidateLocations();
  refresh(slug);
}

/**
 * Whether this outlet takes cash on delivery for one product it stocks —
 * its own or a platform one. Off: a cart sending that product from here
 * can't be paid in cash (lib/routing.ts codAllowed). Same authority as the
 * outlet-wide switch above, which still applies on top.
 */
export async function setProductCod(slug: string, variantId: string, enabled: boolean) {
  const access = await requireOutlet(slug, "outlet_delivery", "update");
  const id = guardInput(idSchema, variantId);
  const codEnabled = guardInput(z.boolean(), enabled);
  const won = await prisma.inventory.updateMany({
    where: { outletId: access.outlet.id, variantId: id },
    data: { codEnabled },
  });
  if (won.count === 0) throw new Error("You don't stock that product");
  await recordAudit({
    action: "UPDATED",
    resource: "outlet_product_cod",
    resourceId: access.outlet.id,
    newData: { variantId: id, codEnabled },
  });
  refresh(slug);
}

// ─── Taking orders ──────────────────────────────

const pauseSchema = z
  .object({
    hours: z.union([z.number().positive().max(24 * 30), z.literal("tomorrow")]),
    reason: optionalTextSchema(120).optional(),
  })
  .strip();

/**
 * Stop new orders for a while (or start them again with null). Routing skips
 * a paused outlet, so its customers are served by the next nursery, and
 * orders offered here but not yet accepted go to them too; orders already
 * accepted carry on. "tomorrow" means the next opening hour.
 */
export async function setOutletPause(slug: string, input: z.input<typeof pauseSchema> | null) {
  const access = await requireOutlet(slug, "outlet_delivery", "update");
  let pausedUntil: Date | null = null;
  let pauseReason: string | null = null;
  if (input !== null) {
    const p = guardInput(pauseSchema, input ?? {});
    if (p.hours === "tomorrow") {
      const o = await prisma.outlet.findUniqueOrThrow({ where: { id: access.outlet.id }, select: { openHour: true } });
      // Tomorrow at opening, India time (UTC+5:30).
      const ist = new Date(Date.now() + 330 * 60_000);
      ist.setUTCDate(ist.getUTCDate() + 1);
      ist.setUTCHours(o.openHour, 0, 0, 0);
      pausedUntil = new Date(ist.getTime() - 330 * 60_000);
    } else {
      pausedUntil = new Date(Date.now() + p.hours * 3_600_000);
    }
    pauseReason = p.reason ?? null;
  }
  await prisma.outlet.update({ where: { id: access.outlet.id }, data: { pausedUntil, pauseReason } });
  await recordAudit({
    action: pausedUntil ? "OUTLET_PAUSED" : "OUTLET_RESUMED",
    resource: "outlet",
    resourceId: access.outlet.id,
    newData: { pausedUntil: pausedUntil?.toISOString() ?? null, reason: pauseReason },
  });
  // Orders already offered here would otherwise sit until each offer runs
  // out: send them on to the next nursery now.
  const rerouted = pausedUntil ? await rerouteOutletOffers(access.outlet.id, "Nursery paused") : 0;
  invalidateLocations();
  refresh(slug);
  revalidatePath(`/store/${slug}`);
  return { rerouted };
}

/** Accept new orders the moment they come in, when everything is in stock here. */
export async function setOutletAutoAccept(slug: string, on: boolean) {
  const access = await requireOutlet(slug, "outlet_delivery", "update");
  const autoAccept = guardInput(z.boolean(), on);
  await prisma.outlet.update({ where: { id: access.outlet.id }, data: { autoAccept } });
  await recordAudit({ action: "UPDATED", resource: "outlet_auto_accept", resourceId: access.outlet.id, newData: { autoAccept } });
  refresh(slug);
}

// ─── Stock from a spreadsheet ───────────────────

const STOCK_IMPORT_MAX_ROWS = 2_000;

/**
 * Counts (and cash-on-delivery choices) from the CSV the Stock page exports,
 * matched by SKU to this outlet's own lines. `apply: false` only checks and
 * reports what would change. on_the_shelf is the physical count, like one
 * typed on the page: what's held for orders right now (read fresh on apply)
 * stays held and the rest is free to sell.
 */
export async function importOutletStockCsv(slug: string, csv: string, apply: boolean) {
  const access = await requireOutlet(slug, "outlet_stock", "update");
  const text = guardInput(z.string().max(1_000_000, "That file is too big"), csv);
  const canSetCod = access.permissions.has("outlet_delivery:update");
  const [header, ...rows] = parseCsv(text);
  const col = (name: string) => header?.findIndex((h) => h.trim().toLowerCase() === name) ?? -1;
  const iSku = col("sku");
  const iCount = col("on_the_shelf");
  const iCod = col("cod");
  if (iSku < 0 || iCount < 0) throw new Error("The file needs the sku and on_the_shelf columns. Download the CSV and edit that.");
  if (rows.length > STOCK_IMPORT_MAX_ROWS) throw new Error(`At most ${STOCK_IMPORT_MAX_ROWS} rows at a time`);

  const lines = await prisma.inventory.findMany({
    where: { outletId: access.outlet.id },
    select: { id: true, available: true, reserved: true, codEnabled: true, variantId: true, variant: { select: { sku: true, name: true, product: { select: { name: true } } } } },
  });
  const committed = await committedStock(access.outlet.id);
  const bySku = new Map(lines.map((l) => [l.variant.sku.toUpperCase(), l]));

  // from/to are shelf counts; free is what's left to sell after what's held.
  const changes: Array<{
    id: string;
    variantId: string;
    label: string;
    from: number;
    to: number;
    free: number;
    seen: { available: number; reserved: number };
    cod?: boolean;
  }> = [];
  const problems: string[] = [];
  rows.forEach((r, n) => {
    const sku = (r[iSku] ?? "").trim().toUpperCase();
    const line = bySku.get(sku);
    if (!line) return void problems.push(`Row ${n + 2}: ${sku || "(no sku)"} isn't one of your lines`);
    const raw = (r[iCount] ?? "").trim();
    const count = Number(raw);
    if (raw === "" || !Number.isInteger(count) || count < 0 || count > 100_000) {
      return void problems.push(`Row ${n + 2}: "${raw}" isn't a count`);
    }
    const codRaw = iCod >= 0 ? (r[iCod] ?? "").trim().toLowerCase() : "";
    const cod = codRaw === "yes" ? true : codRaw === "no" ? false : undefined;
    const codChange = canSetCod && cod !== undefined && cod !== line.codEnabled ? cod : undefined;
    const held = line.reserved + (committed.get(line.variantId) ?? 0);
    const free = shelfToFree(count, held);
    if (free !== line.available || codChange !== undefined) {
      changes.push({
        id: line.id,
        variantId: line.variantId,
        label: `${line.variant.product.name} — ${line.variant.name}`,
        from: line.available + held,
        to: count,
        free,
        seen: { available: line.available, reserved: line.reserved },
        cod: codChange,
      });
    }
  });

  if (apply) {
    for (const c of changes) {
      // Only against the numbers read above: an order landing in between
      // changes what's held, so that line is left for a recount.
      const won = await prisma.inventory.updateMany({
        where: { id: c.id, ...c.seen },
        data: { available: c.free, confirmedAt: new Date(), ...(c.cod !== undefined ? { codEnabled: c.cod } : {}) },
      });
      if (won.count) {
        await logStock(prisma, [
          { outletId: access.outlet.id, variantId: c.variantId, change: c.free - c.seen.available, kind: STOCK_MOVE_KINDS.CSV_IMPORT, userId: access.userId },
        ]);
      } else {
        problems.push(`${c.label}: an order came in while uploading. Count it again.`);
      }
    }
    // Every line in the file was counted, changed or not.
    await prisma.inventory.updateMany({
      where: { outletId: access.outlet.id, variant: { sku: { in: rows.map((r) => (r[iSku] ?? "").trim()) } } },
      data: { confirmedAt: new Date() },
    });
    await recordAudit({
      action: "UPDATED",
      resource: "outlet_stock",
      resourceId: access.outlet.id,
      newData: { via: "csv", lines: changes.length },
    });
    refresh(slug);
  }
  return {
    changes: changes.slice(0, 200).map(({ id, label, from, to, free, cod }) => ({ id, label, from, to, free, cod })),
    changed: changes.length,
    problems: problems.slice(0, 50),
    rows: rows.length,
  };
}

// ─── Team ───────────────────────────────────────

const INVITE_DAYS = 14;

/** A 10-digit Indian mobile, with or without +91 / 0, as E.164. */
const mobileSchema = z
  .string()
  .transform((s) => s.replace(/[\s\-()]/g, ""))
  .pipe(z.string().regex(/^(?:\+?91|0)?[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number"))
  .transform((s) => `+91${s.slice(-10)}`);

/** The number the signed-in user proved at sign-in; an invite is theirs only if it went to it. */
async function signedInPhone() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized: sign-in required");
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { loginPhone: true } });
  return { userId: session.user.id, phone: user?.loginPhone ?? null };
}

/**
 * Invite someone to the team by mobile number and send them the link on
 * WhatsApp. Nothing is granted here: they accept from /outlet once signed in
 * with that number. The answer is the same whether or not the number has an
 * account, so an owner learns nothing about who uses Peace Nursery. Only
 * roles below owner can be offered.
 */
export async function inviteTeamMember(slug: string, mobile: string, roleSlug: string) {
  const access = await requireOutlet(slug, "outlet_team", "manage");
  // Each invite is a paid WhatsApp template from our business number.
  if (!rateLimit(`invite:${access.outlet.id}`, 20, 24 * 60 * 60_000)) {
    throw new Error("That's a lot of invites for one day. Try again tomorrow, or ask Peace Nursery support.");
  }
  const phone = guardInput(mobileSchema, mobile);
  const role = guardInput(z.enum(ASSIGNABLE_OUTLET_ROLES), roleSlug);
  const roleRow = await prisma.role.findUniqueOrThrow({ where: { slug: role } });

  // Re-inviting refreshes the offer (and its role) rather than stacking two.
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000);
  await prisma.outletInvite.upsert({
    where: { outletId_phone: { outletId: access.outlet.id, phone } },
    update: { roleId: roleRow.id, invitedBy: access.userId, expiresAt, acceptedAt: null },
    create: { outletId: access.outlet.id, phone, roleId: roleRow.id, invitedBy: access.userId, expiresAt },
  });
  await recordAudit({
    action: "CREATED",
    resource: "outlet_invite",
    resourceId: access.outlet.id,
    newData: { phone: `…${phone.slice(-4)}`, role },
  });
  const whatsapp = await sendOrderUpdate(phone, "INVITE", [access.outlet.name, roleRow.name, `${SITE_URL}/outlet`]);
  refresh(slug);
  return { ok: true, whatsapp };
}

/** Withdraw an invite that has not been accepted. */
export async function revokeInvite(slug: string, inviteId: string) {
  const access = await requireOutlet(slug, "outlet_team", "manage");
  const id = guardInput(idSchema, inviteId);
  const { count } = await prisma.outletInvite.deleteMany({
    where: { id, outletId: access.outlet.id, acceptedAt: null },
  });
  if (count === 0) throw new Error("Invite not found");
  refresh(slug);
  return { ok: true };
}

/**
 * Accept an invite sent to the signed-in user's own sign-in number. The
 * number is the account's, never the request's, so an invite can only be
 * taken up by the person it was sent to.
 */
export async function acceptOutletInvite(inviteId: string) {
  const { userId, phone } = await signedInPhone();
  if (!phone) throw new Error("Invite not found");
  const id = guardInput(idSchema, inviteId);

  const invite = await prisma.outletInvite.findFirst({
    where: { id, phone, acceptedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true, outletId: true, roleId: true, outlet: { select: { slug: true } } },
  });
  if (!invite) throw new Error("Invite not found");

  await prisma.$transaction([
    prisma.membership.upsert({
      where: { userId_roleId_outletId: { userId, roleId: invite.roleId, outletId: invite.outletId } },
      update: {},
      create: { userId, roleId: invite.roleId, outletId: invite.outletId },
    }),
    prisma.outletInvite.update({ where: { id: invite.id }, data: { acceptedAt: new Date() } }),
  ]);
  await recordAudit({
    action: "CREATED",
    resource: "membership",
    resourceId: invite.outletId,
    newData: { via: "invite", inviteId: invite.id },
  });
  revalidatePath("/outlet");
  return { slug: invite.outlet.slug };
}

/** Turn down an invite sent to the signed-in user's number. */
export async function declineOutletInvite(inviteId: string) {
  const { phone } = await signedInPhone();
  const id = guardInput(idSchema, inviteId);
  if (phone) await prisma.outletInvite.deleteMany({ where: { id, phone, acceptedAt: null } });
  revalidatePath("/outlet");
  return { ok: true };
}

/**
 * Remove a team member. An outlet always keeps at least one owner. Someone
 * with a delivery on the road, a failed one not back, or cash not handed in
 * stays until that's settled; deliveries they were assigned but hadn't taken
 * out go back to needing a rider.
 */
export async function removeTeamMember(slug: string, membershipId: string) {
  const access = await requireOutlet(slug, "outlet_team", "manage");
  const id = guardInput(idSchema, membershipId);

  const membership = await prisma.membership.findFirst({
    where: { id, outletId: access.outlet.id },
    select: { id: true, userId: true, role: { select: { slug: true } } },
  });
  if (!membership) throw new Error("Member not found");
  if (membership.role.slug === "OUTLET_OWNER") {
    const owners = await prisma.membership.count({
      where: { outletId: access.outlet.id, role: { slug: "OUTLET_OWNER" } },
    });
    if (owners <= 1) throw new Error("An outlet needs at least one owner");
  }

  // Not while they have plants or cash of ours: those have to come back first.
  const outletId = access.outlet.id;
  const [out, failed, cash] = await Promise.all([
    prisma.delivery.count({ where: { outletId, riderId: membership.userId, status: S.OUT_FOR_DELIVERY } }),
    prisma.delivery.count({ where: { outletId, riderId: membership.userId, status: S.DELIVERY_FAILED } }),
    prisma.cashCollection.aggregate({
      where: { outletId, riderId: membership.userId, mode: "CASH", depositedAt: null },
      _sum: { amount: true },
    }),
  ]);
  const cashPaise = toPaise(Number(cash._sum.amount ?? 0));
  const open = [
    out && `${out} ${out === 1 ? "delivery" : "deliveries"} out`,
    failed && `${failed} failed ${failed === 1 ? "delivery" : "deliveries"} not brought back`,
    cashPaise && `${formatINR(cashPaise)} cash not handed in`,
  ].filter(Boolean);
  if (open.length) throw new Error(`Can't remove them yet: ${open.join(", ")}. Settle that first.`);

  // Deliveries they were going to take, not yet out: back to "needs a rider".
  const { count: unassigned } = await prisma.delivery.updateMany({
    where: { outletId, riderId: membership.userId, status: { in: [S.ACCEPTED, S.PREPARING, S.READY] } },
    data: { riderId: null },
  });
  await prisma.membership.delete({ where: { id: membership.id } });
  await recordAudit({
    action: "DELETED",
    resource: "membership",
    resourceId: access.outlet.id,
    oldData: { userId: membership.userId, role: membership.role.slug },
    newData: { unassignedDeliveries: unassigned },
  });
  refresh(slug);
  return { ok: true, unassigned };
}
