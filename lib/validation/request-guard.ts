import { z } from "zod";
import { parseOrError, parseOrThrow } from "@/lib/validation";

/**
 * Request-boundary validation (the action/route equivalent of middleware).
 *
 * Server actions and Route Handlers are public POST endpoints. Call sites
 * should run every client payload through these helpers before business logic
 * so a bad body never reaches Prisma.
 *
 * Named `request-guard` rather than "zodValidatorMiddleware" — Next.js App
 * Router has no Express-style middleware chain for server actions; this is
 * the shared guard that fills that role.
 */

/** Validate a server-action argument. Throws a readable Error on failure. */
export function guardInput<T extends z.ZodType>(
  schema: T,
  value: unknown
): z.infer<T> {
  return parseOrThrow(schema, value);
}

/**
 * Validate without throwing — for actions that already return
 * `{ success, error }`.
 */
export function guardInputResult<T extends z.ZodType>(
  schema: T,
  value: unknown
): { success: true; data: z.infer<T> } | { success: false; error: string } {
  return parseOrError(schema, value);
}

/**
 * Read and validate a JSON request body for Route Handlers.
 * Malformed / empty bodies become `{}` then fail schema checks cleanly.
 */
export async function guardJsonBody<T extends z.ZodType>(
  request: Request,
  schema: T
): Promise<
  | { ok: true; data: z.infer<T> }
  | { ok: false; error: string; status: 400 }
> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const result = schema.safeParse(body ?? {});
  if (!result.success) {
    return {
      ok: false,
      status: 400,
      error: result.error.issues[0]?.message ?? "That input is not valid",
    };
  }
  return { ok: true, data: result.data };
}

/**
 * Wrap a handler so its first argument is schema-validated before the
 * handler runs. Useful for thin action exports:
 *
 *   export const createX = withGuardedInput(createXSchema, async (data) => { … })
 */
export function withGuardedInput<T extends z.ZodType, Args extends unknown[], R>(
  schema: T,
  handler: (data: z.infer<T>, ...args: Args) => R
): (raw: unknown, ...args: Args) => R {
  return (raw: unknown, ...args: Args) => handler(guardInput(schema, raw), ...args);
}
