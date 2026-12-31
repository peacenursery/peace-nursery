import { z } from "zod";
import { UserError } from "@/lib/user-error";

/**
 * Runtime validation for server-action arguments.
 *
 * Server actions are public POST endpoints. The browser is not the only thing
 * that can call them — anything able to read an action id out of a page bundle
 * can send whatever body it likes — so the TypeScript signature on an action is
 * documentation, not enforcement. Without a runtime check the first thing to
 * see a hostile argument is Prisma, which fails with an internal error that
 * leaks query structure and, worse, sometimes succeeds: a quantity of -5 is a
 * perfectly valid integer as far as the database is concerned.
 *
 * The schemas here are deliberately small and shared. Per-action ad-hoc `if`
 * checks were the previous state of things and they drifted — some actions
 * checked, most did not, and none agreed on limits.
 */

/**
 * Postgres text columns cannot store U+0000, and Prisma surfaces the rejection
 * as an opaque PrismaClientKnownRequestError. Any string arriving from a URL or
 * a JSON body can carry one, so every text schema strips them at the boundary
 * rather than each call site remembering to.
 */
const NUL_BYTE = String.fromCharCode(0);

export function stripNullBytes(value: string): string {
  // Built from a char code so the byte itself never sits in this source file,
  // where it is invisible in every editor and survives copy-paste unpredictably.
  return value.split(NUL_BYTE).join("");
}

/** Identifiers are cuids here, but the length bound matters more than the shape. */
export const idSchema = z
  .string()
  .min(1, "An id is required")
  .max(64, "That id is not valid")
  .transform(stripNullBytes);

/**
 * Cart and order line quantities.
 *
 * Upper bound is a guard, not a business rule: without one, a single line can
 * be set to a number large enough to overflow the Decimal(10,2) order totals
 * downstream.
 */
export const quantitySchema = z
  .number()
  .int("Quantity must be a whole number")
  .min(1, "Quantity must be at least 1")
  .max(999, "That quantity is too large");

export const ratingSchema = z
  .number()
  .int("A rating must be a whole number")
  .min(1, "A rating must be between 1 and 5")
  .max(5, "A rating must be between 1 and 5");

/**
 * Money, matching the Decimal(10,2) columns it ends up in. The max is the
 * largest value those columns can hold — exceeding it is a Prisma error rather
 * than a validation message unless it is caught here.
 */
export const moneySchema = z
  .number()
  .finite("That amount is not a valid number")
  // Not just above zero: a fraction of a paisa is stored as 0.
  .min(0.01, "That amount must be greater than zero")
  .max(99_999_999.99, "That amount is too large");

/** Free text with a length ceiling, null bytes removed, trimmed. */
export function textSchema(max: number, label = "This field") {
  return z
    .string({ message: `${label} must be text` })
    .transform(stripNullBytes)
    .transform((s) => s.trim())
    .pipe(z.string().min(1, `${label} is required`).max(max, `${label} is too long`));
}

/** Same, but an absent or empty value is allowed and normalises to null. */
export function optionalTextSchema(max: number) {
  return z
    .union([z.string(), z.null(), z.undefined()])
    .transform((s) => (typeof s === "string" ? stripNullBytes(s).trim() : ""))
    .transform((s) => (s.length === 0 ? null : s))
    .pipe(z.string().max(max, "That value is too long").nullable());
}

export const pincodeSchema = z
  .string({ message: "A pincode is required" })
  .transform(stripNullBytes)
  .pipe(z.string().regex(/^[1-9][0-9]{5}$/, "That is not a valid pincode"));

/**
 * URL / catalogue slug. Lowercase letters, digits, and single hyphens between
 * segments — the same shape every create/update form already asks for.
 */
export const slugSchema = z
  .string({ message: "A slug is required" })
  .transform(stripNullBytes)
  .pipe(
    z
      .string()
      .min(1, "A slug is required")
      .max(120, "That slug is too long")
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "That slug is not valid"),
  );

/** Normalised email: trimmed, lowercased, length-bounded. */
export const emailSchema = z
  .string({ message: "An email is required" })
  .transform(stripNullBytes)
  .transform((s) => s.trim().toLowerCase())
  .pipe(
    z
      .string()
      .min(1, "An email is required")
      .email("That email is not valid")
      .max(200, "That email is too long"),
  );

/** Absent / empty → null; otherwise a valid email. */
export function optionalEmailSchema() {
  return z
    .union([z.string(), z.null(), z.undefined()])
    .transform((s) => (typeof s === "string" ? stripNullBytes(s).trim().toLowerCase() : ""))
    .transform((s) => (s.length === 0 ? null : s))
    .pipe(z.string().email("That email is not valid").max(200).nullable());
}

/**
 * Search and filter input arriving from a URL. Never rejects — a bad query
 * string should narrow or ignore the filter, not fail the page render. Callers
 * that want rejection should use textSchema instead.
 */
export function safeQueryString(value: unknown, max = 200): string {
  if (typeof value !== "string") return "";
  return stripNullBytes(value).trim().slice(0, max);
}

/** A page number from a URL. Anything unusable falls back to page 1. */
export function safePageNumber(value: unknown, max = 10_000): number {
  const n = typeof value === "string" ? Number.parseInt(value, 10) : typeof value === "number" ? value : NaN;
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(Math.trunc(n), max);
}

/**
 * One page of a list, from a `?page=` value: pass `skip`/`take` to Prisma,
 * then `pages(total)` to AdminPagination. Server-side, so only the page is loaded.
 */
export function pageSlice(value: unknown, perPage = 20) {
  const page = safePageNumber(value);
  return { page, perPage, skip: (page - 1) * perPage, take: perPage, pages: (total: number) => Math.max(1, Math.ceil(total / perPage)) };
}

/** Constrains a URL value to a known set, falling back to a default. */
export function safeEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/**
 * The fields a customer may set on their own profile.
 *
 * An allowlist rather than a passthrough: the argument used to be spread
 * straight into prisma.user.update, which made every column on User writable by
 * whoever called the action, `email` included.
 */
export const profileSchema = z
  .object({
    name: optionalTextSchema(120).optional(),
    phone: optionalTextSchema(20).optional(),
    image: optionalTextSchema(500).optional(),
  })
  // Unknown keys are dropped, not rejected: a client sending a stale extra
  // field should not see its profile save fail.
  .strip();

export const addressSchema = z
  .object({
    label: optionalTextSchema(60).optional(),
    name: textSchema(120, "Name"),
    phone: textSchema(20, "Phone number"),
    addressLine1: textSchema(200, "Address"),
    addressLine2: optionalTextSchema(200).optional(),
    landmark: optionalTextSchema(200).optional(),
    city: textSchema(100, "City"),
    state: textSchema(100, "State"),
    pincode: pincodeSchema,
    latitude: z.number().finite().min(-90).max(90).nullable().optional(),
    longitude: z.number().finite().min(-180).max(180).nullable().optional(),
    googlePlaceId: optionalTextSchema(200).optional(),
    isDefault: z.boolean().optional(),
  })
  .strip();

/** Every field optional, for edits. */
export const addressUpdateSchema = addressSchema.partial();

/**
 * Parses and throws a single readable message on failure.
 *
 * Actions in this codebase signal failure by throwing, and the message reaches
 * the user, so it must read like a sentence rather than a zod dump.
 */
export function parseOrThrow<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;

  const first = result.error.issues[0];
  throw new UserError(first?.message ?? "That input is not valid");
}

/**
 * Parses without throwing, for actions that return a result object instead.
 * Mirrors the `{ success: false, error }` shape those actions already use.
 */
export function parseOrError<T extends z.ZodType>(
  schema: T,
  value: unknown,
): { success: true; data: z.infer<T> } | { success: false; error: string } {
  const result = schema.safeParse(value);
  if (result.success) return { success: true, data: result.data };
  return { success: false, error: result.error.issues[0]?.message ?? "That input is not valid" };
}

/** An email or an Indian mobile: what an account is signed in with (lib/sign-in-codes.ts `Target`). */
export const signInIdSchema = z
  .string({ message: "Enter your email or mobile number" })
  .transform(stripNullBytes)
  .transform((s) => s.trim())
  .transform((s, ctx): { email: string } | { phone: string } => {
    if (s.includes("@")) {
      const email = emailSchema.safeParse(s);
      if (email.success) return { email: email.data.toLowerCase() };
    } else {
      // Indian mobiles only: also shuts out SMS-pumping to premium numbers.
      const digits = s.replace(/[\s\-()]/g, "");
      const match = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(digits);
      if (match) return { phone: `+91${match[1]}` };
    }
    ctx.addIssue({ code: "custom", message: "Enter a valid email or 10-digit Indian mobile number" });
    return z.NEVER;
  });

export const signInCodeSchema = z
  .string({ message: "Enter the code" })
  .trim()
  .regex(/^\d{6}$/, "The code is 6 digits");
