import { z } from "zod";
import {
  idSchema,
  moneySchema,
  optionalTextSchema,
  parseOrThrow,
  slugSchema,
  textSchema,
} from "@/lib/validation";
import {
  DIFFICULTY_VALUES,
  ENVIRONMENT_VALUES,
  LIGHT_VALUES,
  WATER_VALUES,
} from "@/lib/plant-attributes";

/**
 * Product / variant / media write schemas. The admin form validates for UX;
 * these enforce the same bounds on the public server-action boundary.
 */

const productStatusSchema = z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"], {
  message: "That product status is not valid",
});

const optionalAttr = <T extends string>(values: readonly T[]) =>
  z
    .union([z.enum(values as [T, ...T[]]), z.null()])
    .optional();

const faqSchema = z
  .object({
    question: textSchema(300, "FAQ question"),
    answer: textSchema(2_000, "FAQ answer"),
  })
  .strip();

const stringListSchema = z
  .array(textSchema(300, "Item"))
  .max(20, "Too many items");

const idListSchema = z.array(idSchema).max(50, "Too many ids");

const optionalMoney = moneySchema.optional();
const nullableMoney = moneySchema.nullable().optional();

export const createProductSchema = z
  .object({
    name: textSchema(200, "Name"),
    slug: slugSchema,
    description: optionalTextSchema(20_000).optional(),
    shortDescription: optionalTextSchema(500).optional(),
    careGuide: optionalTextSchema(20_000).optional(),
    productTypeId: idSchema.optional(),
    standardEnabled: z.boolean().optional(),
    quickEnabled: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
    seoTitle: optionalTextSchema(200).optional(),
    seoDescription: optionalTextSchema(500).optional(),
    wateringIntervalDays: z
      .number()
      .int()
      .min(1)
      .max(365)
      .nullable()
      .optional(),
    lightNeed: optionalAttr(LIGHT_VALUES),
    waterNeed: optionalAttr(WATER_VALUES),
    environment: optionalAttr(ENVIRONMENT_VALUES),
    difficulty: optionalAttr(DIFFICULTY_VALUES),
    petSafe: z.boolean().nullable().optional(),
    soilNote: optionalTextSchema(500).optional(),
    buyingReasons: stringListSchema.optional(),
    careTips: stringListSchema.optional(),
    faqs: z.array(faqSchema).max(20).optional(),
    categoryIds: idListSchema.optional(),
    quickZoneIds: idListSchema.optional(),
  })
  .strip();

export const updateProductSchema = createProductSchema
  .partial()
  .extend({
    status: productStatusSchema.optional(),
  })
  .strip();

export const createVariantSchema = z
  .object({
    productId: idSchema,
    name: textSchema(120, "Variant name"),
    sku: textSchema(64, "SKU"),
    price: moneySchema,
    comparePrice: optionalMoney,
    quickPrice: optionalMoney,
    costPrice: optionalMoney,
    weight: z
      .number()
      .finite()
      .min(0)
      .max(100_000)
      .optional(),
  })
  .strip();

export const updateVariantSchema = z
  .object({
    name: textSchema(120, "Variant name").optional(),
    sku: textSchema(64, "SKU").optional(),
    price: moneySchema.optional(),
    comparePrice: nullableMoney,
    quickPrice: nullableMoney,
    costPrice: nullableMoney,
    weight: z.number().finite().min(0).max(100_000).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strip();

export const addProductMediaSchema = z
  .object({
    productId: idSchema,
    url: textSchema(1_000, "URL"),
    storageKey: optionalTextSchema(500).optional(),
    type: optionalTextSchema(40).optional(),
    alt: optionalTextSchema(300).optional(),
    isPrimary: z.boolean().optional(),
  })
  .strip();

export function parseCreateProduct(data: unknown) {
  return parseOrThrow(createProductSchema, data);
}

export function parseUpdateProduct(data: unknown) {
  return parseOrThrow(updateProductSchema, data);
}

export function parseCreateVariant(data: unknown) {
  return parseOrThrow(createVariantSchema, data);
}

export function parseUpdateVariant(data: unknown) {
  return parseOrThrow(updateVariantSchema, data);
}

export function parseAddProductMedia(data: unknown) {
  return parseOrThrow(addProductMediaSchema, data);
}
