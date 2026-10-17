import { z } from "zod";
import {
  idSchema,
  optionalTextSchema,
  pincodeSchema,
  stripNullBytes,
  textSchema,
} from "@/lib/validation";

/**
 * Schemas for outlet / service-area / coverage server actions.
 */

const h3CellSchema = z
  .string()
  .transform(stripNullBytes)
  .pipe(z.string().min(1).max(32, "That cell id is not valid"));

/** Drop blanks first (admin forms often send trailing empties), then validate. */
const pincodeListSchema = z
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

/** Pincode prefixes a courier will not reach, e.g. "744" for the Andamans. */
const prefixListSchema = z
  .array(z.string())
  .max(200, "Too many prefixes")
  .transform((arr) =>
    Array.from(
      new Set(arr.map((p) => stripNullBytes(p).trim()).filter((p) => p.length > 0))
    )
  )
  .pipe(z.array(z.string().regex(/^[1-9][0-9]{0,5}$/, "A prefix is 1–6 digits")));

const etaDays = z
  .number()
  .int("Delivery days must be a whole number")
  .min(0, "Delivery days cannot be negative")
  .max(60, "That delivery range is too long");

const latitude = z.number().finite().min(-90).max(90);
const longitude = z.number().finite().min(-180).max(180);

export const saveAreaCoverageSchema = z
  .object({
    areaId: idSchema,
    cells: z.array(h3CellSchema).max(50_000, "Too many coverage cells"),
  })
  .strip();

export const outletInputSchema = z
  .object({
    name: textSchema(120, "Name"),
    slug: z
      .string()
      .transform(stripNullBytes)
      .pipe(
        z
          .string()
          .min(2, "Slug is too short")
          .max(80, "Slug is too long")
          .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lower-case letters, numbers and dashes")
      ),
    type: z.enum(["OWN", "PARTNER"], { message: "Choose own or partner" }),
    status: z.enum(["APPLIED", "ACTIVE", "SUSPENDED", "REJECTED"], {
      message: "That status is not valid",
    }),
    legalName: optionalTextSchema(200).optional(),
    gstin: optionalTextSchema(20).optional(),
    phone: optionalTextSchema(20).optional(),
    email: optionalTextSchema(200).optional(),
    about: optionalTextSchema(2_000).optional(),
    addressLine1: textSchema(200, "Address"),
    addressLine2: optionalTextSchema(200).optional(),
    city: textSchema(100, "City"),
    state: textSchema(100, "State"),
    pincode: pincodeSchema,
    latitude: latitude.nullable().optional(),
    longitude: longitude.nullable().optional(),
    operatingHours: optionalTextSchema(100).optional(),
    prepDays: etaDays,
    courierEnabled: z.boolean(),
    courierEtaDaysMin: etaDays,
    courierEtaDaysMax: etaDays,
    courierExcludedPrefixes: prefixListSchema,
  })
  .strip()
  .superRefine((data, ctx) => {
    // Only Peace Nursery's own outlets ship by courier (D6).
    if (data.courierEnabled && data.type !== "OWN") {
      ctx.addIssue({
        code: "custom",
        path: ["courierEnabled"],
        message: "Only own outlets can ship by courier",
      });
    }
    if (data.courierEtaDaysMax < data.courierEtaDaysMin) {
      ctx.addIssue({
        code: "custom",
        path: ["courierEtaDaysMax"],
        message: "Courier delivery needs a valid day range",
      });
    }
  });

export const serviceAreaInputSchema = z
  .object({
    name: textSchema(120, "Name"),
    pincodes: pincodeListSchema,
    etaDaysMin: etaDays,
    etaDaysMax: etaDays,
    centerLat: latitude.nullable().optional(),
    centerLng: longitude.nullable().optional(),
    radiusKm: z
      .number()
      .finite()
      .positive("Radius must be a positive number of kilometres")
      .max(500)
      .nullable()
      .optional(),
    isActive: z.boolean().optional(),
    regenerateCoverage: z.boolean().optional(),
  })
  .strip()
  .superRefine((data, ctx) => {
    if (data.etaDaysMax < data.etaDaysMin) {
      ctx.addIssue({
        code: "custom",
        path: ["etaDaysMax"],
        message: "Delivery needs a valid day range",
      });
    }
  });
