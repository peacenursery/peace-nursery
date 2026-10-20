/**
 * Calling server actions over HTTP.
 *
 * Server actions are ordinary POST endpoints. Next decides an incoming request
 * is an action purely from the method plus a `next-action` header carrying the
 * action's id (next/dist/server/lib/server-action-request-meta.js:24-48), and
 * with `content-type: text/plain` it reads the body as a UTF-8 string and hands
 * it to React's decodeReply (action-handler.js:770-798). For JSON-serialisable
 * arguments React's encodeReply emits a plain JSON array — so `JSON.stringify(args)`
 * is byte-identical to what the browser would have sent.
 *
 * Deliberately NOT sending `Next-Router-State-Tree`: it asks Next to re-render
 * the page alongside the action result. Omitting it returns just the result,
 * which is both faster and much easier to parse.
 *
 * Why HTTP rather than importing the action module directly: lib/auth-guard.ts
 * starts with `import "server-only"`, and every guarded action funnels through
 * requireAdmin() -> auth() -> cookies(), which needs Next's request-scoped
 * AsyncLocalStorage. A bare bun process has none of that. Importing the module
 * would test a fiction; POSTing to the server tests proxy.ts, auth, the guards
 * and Prisma exactly as a browser would hit them.
 */

import { readFileSync } from "node:fs";
import { BASE } from "./env";
import { pnFetch, type FetchOpts } from "./net";

type ManifestEntry = {
  workers: Record<string, unknown>;
  filename: string;
  exportedName: string;
};

/**
 * `next dev` and `next build` produce different manifests with ZERO overlapping
 * ids, and this repo has a stale build manifest sitting next to the live dev
 * one. Reading the wrong file yields ids the running server has never heard of.
 */
const DEV_MANIFEST = ".next/dev/server/server-reference-manifest.json";
const PROD_MANIFEST = ".next/server/server-reference-manifest.json";

let cache: Record<string, ManifestEntry> | null = null;

/**
 * The dev manifest is populated lazily, as routes compile — it grows as the
 * suite touches pages. Always `force` after warming, or half the actions in the
 * app simply will not be listed yet.
 */
export function loadActions(force = false): Record<string, ManifestEntry> {
  if (cache && !force) return cache;
  const path = process.env.PN_PROD ? PROD_MANIFEST : DEV_MANIFEST;
  try {
    cache = JSON.parse(readFileSync(path, "utf8")).node as Record<string, ManifestEntry>;
  } catch (err) {
    throw new Error(`Could not read the action manifest at ${path}. Is \`next dev\` running? (${(err as Error).message})`);
  }
  return cache;
}

export function actionCount(): number {
  return Object.keys(loadActions()).length;
}

/** Every action the manifest currently knows about, grouped by source file. */
export function actionsByFile(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const entry of Object.values(loadActions())) {
    const list = out.get(entry.filename) ?? [];
    list.push(entry.exportedName);
    out.set(entry.filename, list);
  }
  return out;
}

export type ResolvedAction = { id: string; url: string };

/**
 * `file` is as the manifest records it, e.g. "lib/actions/orders.ts".
 *
 * The action is POSTed to a page that bundles it — `workers` lists exactly
 * those — because a page that does not import the action cannot resolve its id.
 */
export function resolveAction(file: string, exportName: string, fresh = false): ResolvedAction {
  const manifest = loadActions(fresh);
  for (const [id, entry] of Object.entries(manifest)) {
    if (entry.filename === file && entry.exportedName === exportName) {
      const urls = Object.keys(entry.workers).map(workerToUrl);

      // Prefer a page proxy.ts does not gate.
      //
      // Which page comes first in `workers` is just manifest insertion order,
      // and for many customer-facing actions that happens to be an /admin/*
      // page. POSTing there as a customer makes the PAGE render throw
      // "Unauthorized: admin role required" — and because the flight payload
      // then carries an error row, the action's own perfectly successful
      // result gets reported as a failure. That reads exactly like an authz
      // bug and is not one.
      //
      // Admin-only actions have no public worker, so they still resolve to an
      // /admin page and still exercise the proxy gate. Only actions that a
      // customer can legitimately reach change behaviour here.
      //
      // Dynamic routes are deprioritised for a related reason: a worker URL is
      // a route PATTERN, so POSTing to "/shop/[slug]" renders a product
      // literally named "[slug]" and calls notFound(). Some actions are
      // reachable ONLY from a dynamic route, so this cannot always be avoided —
      // parseActionFlight ignores page-level notFound/redirect digests for
      // exactly that case.
      const isGated = (u: string) => u.startsWith("/admin") || u.startsWith("/account");
      const isDynamic = (u: string) => u.includes("[");

      const reachable =
        urls.find((u) => !isGated(u) && !isDynamic(u)) ?? urls.find((u) => !isGated(u)) ?? urls[0]!;

      return { id, url: reachable };
    }
  }
  // The manifest grows as routes compile; a page a test rendered after the
  // first read is only in a fresh copy.
  if (!fresh) return resolveAction(file, exportName, true);
  throw new Error(
    `Action ${file}#${exportName} is not in the dev manifest (${Object.keys(manifest).length} known). ` +
      `The dev server compiles lazily — warm a route that imports it first.`,
  );
}

/**
 * A URL that bundles this action AND is not matched by proxy.ts.
 *
 * This is the attacker's-eye view. proxy.ts only matches /admin/* and
 * /account/*, so an action that is ALSO bundled into a public page can be
 * POSTed there with no session at all — the route gate never runs, and the only
 * thing left is the guard inside the action body. Bundling is decided by the
 * import graph, not by intent: `deleteProduct` reaches the homepage because the
 * homepage imports something from lib/actions/products.ts.
 *
 * Returns null when every worker is behind the proxy, i.e. the route gate does
 * hold for this action.
 */
export function publicWorkerFor(file: string, exportName: string): string | null {
  const manifest = loadActions();
  for (const entry of Object.values(manifest)) {
    if (entry.filename !== file || entry.exportedName !== exportName) continue;
    for (const worker of Object.keys(entry.workers)) {
      const url = workerToUrl(worker);
      if (!url.startsWith("/admin") && !url.startsWith("/account")) return url;
    }
    return null;
  }
  return null;
}

/** True when the manifest knows the action; lets a tier skip loudly instead of failing. */
export function hasAction(file: string, exportName: string): boolean {
  try {
    resolveAction(file, exportName);
    return true;
  } catch {
    return false;
  }
}

/** "app/(admin)/admin/products/new/page" -> "/admin/products/new" */
function workerToUrl(worker: string): string {
  const url =
    "/" +
    worker
      .replace(/^app\//, "")
      .replace(/\/page$/, "")
      .replace(/\/route$/, "")
      .replace(/\([^)]*\)\/?/g, "");
  return url.replace(/\/+$/, "") || "/";
}

export type ActionResult = {
  res: Response;
  status: number;
  /** The action's return value, when it returned one. */
  value: unknown;
  /** The thrown error, as Next serialised it. Dev mode does not redact it. */
  error: { name?: string; message?: string; digest?: string } | null;
  /**
   * A notFound()/redirect() produced by rendering the page we POSTed to, not
   * by the action. Diagnostic only — never a failure of the call itself.
   */
  pageOutcome: string | null;
  raw: string;
};

export async function callAction(
  file: string,
  exportName: string,
  args: unknown[] = [],
  opts: FetchOpts & { postTo?: string } = {},
): Promise<ActionResult> {
  const { id, url } = resolveAction(file, exportName);
  const { postTo, headers, ...rest } = opts;

  const res = await pnFetch(postTo ?? url, {
    ...rest,
    method: "POST",
    headers: {
      "next-action": id,
      "content-type": "text/plain;charset=UTF-8",
      // Must match Host. Bun sends no Origin and action-handler.js:440-445 only
      // warns in that case, but sending it keeps the dev console readable.
      origin: BASE,
      ...(headers as Record<string, string> | undefined),
    },
    body: JSON.stringify(args),
  });

  if (res.headers.get("x-nextjs-action-not-found")) {
    throw new Error(`Server ${id} rejected as unknown — manifest is stale relative to the running server.`);
  }

  const raw = await res.text();
  const { value, error, pageOutcome } = parseActionFlight(raw);
  return { res, status: res.status, value, error, pageOutcome, raw };
}

/**
 * Flight rows look like `0:{"a":"$@1",…}` (row 0 names which row holds the
 * result) then either `1:<json>` for a value or `1:E{…}` for a thrown error.
 */
export function parseActionFlight(text: string): {
  value: unknown;
  error: ActionResult["error"];
  pageOutcome: string | null;
} {
  let resultRow: string | null = null;
  /** A notFound()/redirect() from the page we posted to, kept for diagnostics. */
  let pageOutcome: string | null = null;
  let value: unknown;
  let error: ActionResult["error"] = null;

  for (const line of text.split("\n")) {
    const m = /^([0-9a-f]+):(E?)([\s\S]*)$/.exec(line);
    if (!m) continue;
    const [, row, isError, payload] = m;

    if (row === "0" && !isError) {
      try {
        const head = JSON.parse(payload) as { a?: unknown };
        if (typeof head.a === "string") resultRow = head.a.replace("$@", "");
      } catch {
        /* row 0 is not always the envelope; fall through */
      }
      continue;
    }

    if (isError) {
      let parsed: ActionResult["error"];
      try {
        parsed = JSON.parse(payload) as ActionResult["error"];
      } catch {
        parsed = { message: payload.slice(0, 300) };
      }

      // NEXT_HTTP_ERROR_FALLBACK (notFound/forbidden) and NEXT_REDIRECT are
      // outcomes of rendering the PAGE we happened to POST to, not of the
      // action. They share the flight payload with the action's result, so
      // treating them as the action's error reports a perfectly successful call
      // as a failure.
      //
      // This bites whenever the only page bundling an action is a dynamic
      // route: POSTing to "/shop/[slug]" renders a product literally named
      // "[slug]", which calls notFound(). The wishlist actions are reachable
      // only from that page and from /account/wishlist, so there is no URL that
      // avoids it — the payload has to be read correctly instead.
      const digest = String(parsed?.digest ?? "");
      if (digest.startsWith("NEXT_HTTP_ERROR_FALLBACK") || digest.startsWith("NEXT_REDIRECT")) {
        pageOutcome = digest;
        continue;
      }

      error = parsed;
      continue;
    }

    // `D"…"` rows are timing/debug chunks, not the return value.
    if ((resultRow === null || row === resultRow) && payload && !payload.startsWith('D"')) {
      try {
        const parsed = JSON.parse(payload);
        // React encodes `undefined` on the wire as the string "$undefined"
        // (its sentinel for values JSON cannot represent). Left as-is it reads
        // as a returned value, so an action that deliberately returns nothing
        // looks like one that returned data.
        value = parsed === "$undefined" ? undefined : parsed;
      } catch {
        /* non-JSON chunk, ignore */
      }
    }
  }

  return { value, error, pageOutcome };
}

const REJECTION_RE = /unauthorized|forbidden|sign-?in required|not authenticated|permission|admin role/i;

/**
 * Did a guard refuse this call?
 *
 * Three different shapes mean "refused" in this codebase, and all three are
 * legitimate — treating only the first as a rejection produces a suite full of
 * false alarms:
 *
 *  1. the action threw — HTTP 500 with an error row in the flight payload;
 *  2. the action returned `{ success: false, error: "Unauthorized: …" }` —
 *     HTTP 200, because returning a result object is a deliberate pattern here
 *     for actions called from forms;
 *  3. proxy.ts redirected the POST — HTTP 307, which happens when the action is
 *     bundled only into pages under /admin or /account.
 *
 * Case 3 is worth reading carefully: it means the request never reached the
 * action. That is a real defence, but it is a defence of the URL, not of the
 * action — see the "bundled-only-in-admin" probe in 80-authz-matrix.
 */
export function isUnauthorized(r: ActionResult): boolean {
  if (REJECTION_RE.test(r.error?.message ?? "")) return true;
  if (r.status === 307 || r.status === 302) return true;

  const v = r.value as { success?: boolean; error?: string } | null | undefined;
  if (v && typeof v === "object" && v.success === false && REJECTION_RE.test(v.error ?? "")) return true;

  return false;
}

/** Rejection shape, for reporting which defence actually fired. */
export function rejectionKind(r: ActionResult): "threw" | "result-object" | "proxy-redirect" | "none" {
  if (REJECTION_RE.test(r.error?.message ?? "")) return "threw";
  if (r.status === 307 || r.status === 302) return "proxy-redirect";
  const v = r.value as { success?: boolean; error?: string } | null | undefined;
  if (v && typeof v === "object" && v.success === false && REJECTION_RE.test(v.error ?? "")) return "result-object";
  return "none";
}
