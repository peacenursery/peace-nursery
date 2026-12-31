/**
 * Messages meant for the person using the site.
 *
 * In production Next replaces the message of anything thrown in a server action
 * with generic text and sends only `digest`, so "Settle the cash first" never
 * reached anyone. A UserError carries its message in the digest; errorText()
 * reads it back. Anything else thrown (Prisma, storage, a missing key) stays
 * hidden and shows the caller's own fallback.
 */
const PREFIX = "user:";

export class UserError extends Error {
  readonly digest: string;
  constructor(message: string) {
    super(message);
    this.digest = PREFIX + message;
  }
}

/** What to show for a caught error. */
export function errorText(error: unknown, fallback: string): string {
  const digest = (error as { digest?: unknown } | null)?.digest;
  if (typeof digest === "string") return digest.startsWith(PREFIX) ? digest.slice(PREFIX.length) : fallback;
  // No digest: thrown in the browser itself (an upload too large, say).
  return error instanceof Error && error.message ? error.message : fallback;
}

/** The code to quote to support on an error page; null when the message says it all. */
export const errorReference = (error: { digest?: string }) =>
  error.digest && !error.digest.startsWith(PREFIX) ? error.digest : null;
