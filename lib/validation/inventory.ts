import { z } from "zod";
import {
  idSchema,
  optionalTextSchema,
  pincodeSchema,
  stripNullBytes,
  textSchema,
} from "@/lib/validation";

/**
 * Schemas for inventory / service-zone / coverage server actions.
 */

const nonNegativeMoneySchema = z
  .number()
  .finite("That amount is not a valid number")
  .min(0, "That amount cannot be negative")
  .max(99_999_999.99, "That amount is too large");

const h3CellSchema = z
  .string()
  .transform(stripNullBytes)
  .pipe(z.string().min(1).max(32, "That cell id is not valid"));

/** Drop blanks first (admin forms often send trailing empties), then validate. */
const zonePincodesSchema = z
  .array(z.string())
  .max(5_000, "Too many pincodes")
  .transform((arr) =>
    Array.from(
      new Set(
        arr
          .map((p) => stripNullBytes(p).trim())
          .filter((p) => p.length > 0)
      )
    )
  )
  .pipe(z.array(pincodeSchema));

export const saveZoneCoverageSchema = z
  .object({
    zoneId: idSchema,
    cells: z.array(h3CellSchema).max(50_000, "Too many coverage cells"),
  })
  .strip();

export const updateZoneDeliveryPromiseSchema = z
  .object({
    quickEtaMinutes: z
      .number()
      .int("Quick delivery must be a whole number of minutes")
      .positive("Quick delivery must be a positive number of minutes")
      .max(24 * 60, "Quick delivery promise is too large")
      .nullable(),
    standardEtaDaysMin: z
      .number()
      .int("Standard delivery needs a valid day range")
      .positive("Standard delivery needs a valid day range")
      .max(60, "Standard delivery range is too large"),
    standardEtaDaysMax: z
      .number()
      .int("Standard delivery needs a valid day range")
      .positive("Standard delivery needs a valid day range")
      .max(60, "Standard delivery range is too large"),
  })
  .strip()
  .superRefine((data, ctx) => {
    if (data.standardEtaDaysMax < data.standardEtaDaysMin) {
      ctx.addIssue({
        code: "custom",
        path: ["standardEtaDaysMax"],
        message: "Standard delivery needs a valid day range",
      });
    }
  });

export const createServiceZoneSchema = z
  .object({
    name: textSchema(120, "Name"),
    city: textSchema(100, "City"),
    region: optionalTextSchema(100).optional(),
    pincodes: zonePincodesSchema,
    fulfilmentLocationId: idSchema.optional(),
    deliveryFee: nonNegativeMoneySchema.optional(),
    freeDeliveryAbove: nonNegativeMoneySchema.optional(),
    minimumOrder: nonNegativeMoneySchema.optional(),
    quickEnabled: z.boolean().optional(),
    quickEtaMinutes: z
      .number()
      .int("Quick promise must be a whole number of minutes")
      .positive("Quick promise must be a whole number of minutes")
      .max(24 * 60)
      .optional(),
    centerLat: z.number().finite().min(-90).max(90).optional(),
    centerLng: z.number().finite().min(-180).max(180).optional(),
    radius: z
      .number()
      .finite()
      .positive("Radius must be a positive number of kilometres")
      .max(500)
      .optional(),
  })
  .strip();

export const updateServiceZoneSchema = z
  .object({
    name: textSchema(120, "Name"),
    city: textSchema(100, "City"),
    region: optionalTextSchema(100).optional(),
    pincodes: zonePincodesSchema,
    fulfilmentLocationId: idSchema.nullable().optional(),
    deliveryFee: nonNegativeMoneySchema.nullable().optional(),
    freeDeliveryAbove: nonNegativeMoneySchema.nullable().optional(),
    minimumOrder: nonNegativeMoneySchema.nullable().optional(),
    quickEnabled: z.boolean().optional(),
    quickEtaMinutes: z
      .number()
      .int("Quick promise must be a whole number of minutes")
      .positive("Quick promise must be a whole number of minutes")
      .max(24 * 60)
      .nullable()
      .optional(),
    standardEtaDaysMin: z
      .number()
      .int("Standard delivery needs a valid day range")
      .positive("Standard delivery needs a valid day range")
      .max(60),
    standardEtaDaysMax: z
      .number()
      .int("Standard delivery needs a valid day range")
      .positive("Standard delivery needs a valid day range")
      .max(60),
    centerLat: z.number().finite().min(-90).max(90).nullable().optional(),
    centerLng: z.number().finite().min(-180).max(180).nullable().optional(),
    radius: z
      .number()
      .finite()
      .positive("Radius must be a positive number of kilometres")
      .max(500)
      .nullable()
      .optional(),
    regenerateCoverage: z.boolean().optional(),
  })
  .strip()
  .superRefine((data, ctx) => {
    if (data.standardEtaDaysMax < data.standardEtaDaysMin) {
      ctx.addIssue({
        code: "custom",
        path: ["standardEtaDaysMax"],
        message: "Standard delivery needs a valid day range",
      });
    }
  });
