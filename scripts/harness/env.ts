/**
 * Harness configuration and safety preflight.
 *
 * The harness writes to whatever database the dev server is talking to, so the
 * first thing it does is prove that database is not production. The checks are
 * deliberately blunt: a false abort costs an env var, a false pass costs real
 * customer data.
 */

import "dotenv/config";

export const BASE = process.env.PN_BASE_URL ?? "http://localhost:3000";

/**
 * Prefix on every row the harness creates. Everything is either named with it
 * or owned by a user whose email starts with it, so teardown never has to
 * guess whether a row was ours.
 */
export const NS = "pntest_";

/**
 * Reserved by RFC 2606 — cannot resolve, cannot collide with a real account,
 * and cannot receive mail if a test accidentally triggers Resend.
 */
export const TEST_EMAIL_DOMAIN = "pntest.invalid";

/**
 * Distinguishes concurrent runs from each other. Without it, two runs started
 * in the same second could mint colliding identifiers.
 */
export const RUN_ID = process.env.PN_RUN_ID ?? Date.now().toString(36);

/** Mutating tiers check this so the read-only tiers can run alone. */
export const ALLOW_WRITES = process.env.PN_ALLOW_WRITES !== "0";

const OVERRIDE = "PN_I_KNOW_WHAT_IM_DOING";

function dbHost(): string {
  const url = process.env.DATABASE_URL;
  if (!url) return "(DATABASE_URL unset)";
  try {
    // Hostname only — never log the URL itself, it carries the password.
    return new URL(url).hostname;
  } catch {
    return "(unparseable)";
  }
}

let preflightDone = false;

/**
 * Call once, from 00-preflight. Throws rather than returning a boolean: a
 * harness that quietly skips its own safety check is worse than one that
 * refuses to start.
 */
export function assertSafeTarget(): void {
  if (preflightDone) return;

  if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(BASE)) {
    throw new Error(
      `Harness is localhost-only. PN_BASE_URL is "${BASE}". ` +
        `It creates and deletes rows and spoofs x-forwarded-for; neither belongs on a shared host.`,
    );
  }

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is unset — the harness cannot forge sessions or clean up after itself.");
  }

  const host = dbHost();
  if (/prod/i.test(host) && !process.env[OVERRIDE]) {
    throw new Error(
      `Refusing to run: DATABASE_URL host "${host}" looks like production. ` +
        `Set ${OVERRIDE}=1 if this is genuinely a dev database.`,
    );
  }

  console.log(`[harness] target ${BASE} · db host ${host} · run ${RUN_ID}`);
  preflightDone = true;
}

/** Unique, namespaced, traceable back to the file that made it. */
export function testId(label: string): string {
  return `${NS}${label}_${RUN_ID}_${crypto.randomUUID().slice(0, 8)}`;
}

export function testEmail(label: string): string {
  return `${testId(label)}@${TEST_EMAIL_DOMAIN}`;
}
