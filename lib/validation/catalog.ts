import { z } from "zod";
import {
  idSchema,
  optionalTextSchema,
  slugSchema,
  stripNullBytes,
  textSchema,
} from "@/lib/validation";

/**
 * Runtime schemas for catalogue CMS server actions: categories, collections,
 * and content blocks. Kept here so create/update share the same enums and
 * length bounds rather than drifting per call site.
 */

const COMMERCE_MODES = ["STANDARD", "QUICK", "BOTH"] as const;

const CONTENT_BLOCK_TYPES = [
  "HERO",
  "BANNER",
  "SECTION",
  "PROMO",
  "ANNOUNCEMENT",
] as const;

const sortOrderSchema = z
  .number()
  .int("Sort order must be a whole number")
  .min(0, "Sort order cannot be negative")
  .max(10_000, "Sort order is too large");

/** Optional datetime from an admin form. Accepts Date, ISO strings, or null. */
const optionalDateSchema = z
  .union([z.date(), z.string(), z.null()])
  .transform((v, ctx) => {
    if (v === null || v === "") return null;
    const d = v instanceof Date ? v : new Date(v);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: "custom", message: "That date is not valid" });
      return z.NEVER;
    }
    return d;
  })
  .optional()
  .nullable();

export const createCategorySchema = z
  .object({
    name: textSchema(120, "Name"),
    slug: slugSchema,
    description: optionalTextSchema(2_000).optional(),
    image: optionalTextSchema(500).optional(),
    icon: optionalTextSchema(120).optional(),
    parentId: idSchema.optional(),
    sortOrder: sortOrderSchema.optional(),
    seoTitle: optionalTextSchema(200).optional(),
    seoDescription: optionalTextSchema(500).optional(),
  })
  .strip();

export const updateCategorySchema = z
  .object({
    name: textSchema(120, "Name").optional(),
    slug: slugSchema.optional(),
    description: optionalTextSchema(2_000).optional(),
    image: optionalTextSchema(500).optional(),
    icon: optionalTextSchema(120).optional(),
    parentId: idSchema.nullable().optional(),
    sortOrder: sortOrderSchema.optional(),
    isActive: z.boolean().optional(),
    seoTitle: optionalTextSchema(200).optional(),
    seoDescription: optionalTextSchema(500).optional(),
  })
  .strip();

export const createCollectionSchema = z
  .object({
    name: textSchema(120, "Name"),
    slug: slugSchema,
    description: optionalTextSchema(2_000).optional(),
    image: optionalTextSchema(500).optional(),
    commerceMode: z
      .enum(COMMERCE_MODES, { message: "That commerce mode is not valid" })
      .optional(),
    startDate: optionalDateSchema,
    endDate: optionalDateSchema,
  })
  .strip();

export const updateCollectionSchema = z
  .object({
    name: textSchema(120, "Name").optional(),
    description: optionalTextSchema(2_000).optional(),
    image: optionalTextSchema(500).optional(),
    isActive: z.boolean().optional(),
    commerceMode: z
      .enum(COMMERCE_MODES, { message: "That commerce mode is not valid" })
      .optional(),
  })
  .strip();

/** Loose JSON bag for the CMS content field — shape is type-specific. */
const contentJsonSchema = z.record(z.string(), z.unknown()).optional();

export const createContentBlockSchema = z
  .object({
    type: z.enum(CONTENT_BLOCK_TYPES, {
      message: "That content type is not valid",
    }),
    title: textSchema(200, "Title"),
    subtitle: optionalTextSchema(500).optional(),
    content: contentJsonSchema,
    image: optionalTextSchema(500).optional(),
    link: optionalTextSchema(500).optional(),
    page: textSchema(40, "Page").optional(),
    sortOrder: sortOrderSchema.optional(),
  })
  .strip();

export const updateContentBlockSchema = z
  .object({
    type: z
      .enum(CONTENT_BLOCK_TYPES, { message: "That content type is not valid" })
      .optional(),
    title: textSchema(200, "Title").optional(),
    subtitle: optionalTextSchema(500).optional(),
    content: contentJsonSchema,
    image: optionalTextSchema(500).optional(),
    link: optionalTextSchema(500).optional(),
    page: textSchema(40, "Page").optional(),
    sortOrder: sortOrderSchema.optional(),
    isActive: z.boolean().optional(),
    startDate: optionalDateSchema,
    endDate: optionalDateSchema,
  })
  .strip();

export const saveSearchDiscoverySchema = z
  .object({
    categorySlugs: z.array(slugSchema).max(8, "Too many categories"),
    productSlugs: z.array(slugSchema).max(12, "Too many products"),
    isActive: z.boolean(),
  })
  .strip();

/** Storage object key bounds for signed-read helpers. */
export const mediaKeySchema = z
  .string({ message: "A media key is required" })
  .transform(stripNullBytes)
  .pipe(
    z
      .string()
      .min(1, "A media key is required")
      .max(512, "That media key is too long")
      .refine((k) => !k.includes("..") && !k.startsWith("/"), {
        message: "That media key is not valid",
      }),
  );

export const mediaKeysSchema = z
  .array(mediaKeySchema)
  .max(50, "Too many media keys");
