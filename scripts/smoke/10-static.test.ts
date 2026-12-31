/**
 * Static analysis: no HTTP, no database, no dev server required. Two external
 * processes (tsc, eslint) plus in-process invariants on the route table that
 * scripts/harness/routes.ts derives from the filesystem.
 *
 * KNOWN, ACCEPTED noise in `tsc --noEmit`: every file under scripts/smoke/
 * does `import { test, expect, ... } from "bun:test"`, and this repo's
 * tsconfig.json has no `types: ["bun-types"]` entry (and we are told not to
 * add one) — so tsc reports "Cannot find module 'bun:test'" once per smoke
 * file, unconditionally, whether or not the test content is otherwise sound.
 * Verified by running `bunx tsc --noEmit` by hand before writing this file.
 * Those specific lines are filtered out before asserting; everything else
 * tsc reports is real signal and is asserted on as-is (in particular: this
 * repo ALSO has a plain `Cannot find module 'bun'` error from
 * scripts/harness/routes.ts's `import { Glob } from "bun"`, and a genuine
 * TS2345 type error in scripts/harness/session.ts — neither of those is a
 * "bun:test types" artifact, so neither is filtered. We were told not to fix
 * bugs or touch scripts/harness/, so if those remain, this test stays red
 * and the failure message carries the real compiler output for triage).
 */

import { test, expect } from "bun:test";
import { discoverRoutes, paramResolvers } from "../harness/routes";

const TRUNCATE = 3000;

function truncate(s: string, max = TRUNCATE): string {
  return s.length > max ? `${s.slice(0, max)}\n...[truncated, ${s.length} chars total]` : s;
}

/** Lines that exist only because tsconfig has no bun-types — see file header. */
function isKnownBunTestNoise(line: string): boolean {
  return /error TS2307: Cannot find module 'bun:test'/.test(line);
}

test(
  "tsc --noEmit exits 0 (bun:test module-resolution noise filtered)",
  async () => {
    const proc = Bun.spawn(["bunx", "tsc", "--noEmit"], {
      stdout: "pipe",
      stderr: "pipe",
      cwd: process.cwd(),
    });
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    const combined = `${stdout}\n${stderr}`;

    if (exitCode === 0) {
      expect(exitCode).toBe(0);
      return;
    }

    const filteredLines = combined.split("\n").filter((line) => !isKnownBunTestNoise(line));
    const remaining = filteredLines.join("\n").trim();

    expect(
      remaining.length === 0,
      `tsc --noEmit failed with errors beyond the known bun:test module-resolution noise:\n\n${truncate(remaining)}`,
    ).toBe(true);
  },
  300_000,
);

test(
  "bun run lint (eslint) exits 0",
  async () => {
    const proc = Bun.spawn(["bun", "run", "lint"], {
      stdout: "pipe",
      stderr: "pipe",
      cwd: process.cwd(),
    });
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    const combined = `${stdout}\n${stderr}`.trim();

    expect(exitCode, `bun run lint exited ${exitCode}:\n\n${truncate(combined)}`).toBe(0);
  },
  300_000,
);

// ---------------------------------------------------------------------------
// Route-table invariants
// ---------------------------------------------------------------------------

test("discoverRoutes() finds at least 40 routes", async () => {
  const routes = await discoverRoutes();
  expect(routes.length, `found ${routes.length}: ${routes.map((r) => r.url).join(", ")}`).toBeGreaterThanOrEqual(40);
});

test("discoverRoutes() has no duplicate URLs", async () => {
  const routes = await discoverRoutes();
  const seen = new Map<string, string[]>();
  for (const r of routes) {
    seen.set(r.url, [...(seen.get(r.url) ?? []), r.file]);
  }
  const dupes = [...seen.entries()].filter(([, files]) => files.length > 1);
  expect(dupes, `duplicate URLs: ${dupes.map(([url, files]) => `${url} <- ${files.join(", ")}`).join("; ")}`).toEqual(
    [],
  );
});

test("every discovered URL starts with /", async () => {
  const routes = await discoverRoutes();
  const bad = routes.filter((r) => !r.url.startsWith("/"));
  expect(bad, `not rooted at /: ${bad.map((r) => r.url).join(", ")}`).toEqual([]);
});

test("no discovered URL contains ( or ) — route groups must be stripped", async () => {
  const routes = await discoverRoutes();
  const bad = routes.filter((r) => r.url.includes("(") || r.url.includes(")"));
  expect(bad, `un-stripped route group(s): ${bad.map((r) => `${r.url} (${r.file})`).join(", ")}`).toEqual([]);
});

test("every route whose URL contains [ is flagged dynamic", async () => {
  const routes = await discoverRoutes();
  const bad = routes.filter((r) => r.url.includes("[") && !r.dynamic);
  expect(
    bad,
    `contains "[" but dynamic===false: ${bad.map((r) => `${r.url} (${r.file})`).join(", ")}`,
  ).toEqual([]);
});

/**
 * Drift guard: a new dynamic route with no paramResolvers entry silently
 * loses coverage in every tier that resolves concreteUrl() and skips when it
 * comes back null — the route stops being exercised and nothing goes red.
 */
test("every dynamic route has a paramResolvers entry", async () => {
  const routes = await discoverRoutes();
  const dynamicRoutes = routes.filter((r) => r.dynamic);
  const missing = dynamicRoutes.filter((r) => !(r.url in paramResolvers));
  expect(
    missing,
    `dynamic route(s) with no paramResolvers entry in scripts/harness/routes.ts: ${missing
      .map((r) => `${r.url} (${r.file})`)
      .join(", ")}`,
  ).toEqual([]);
});

test("messages for people survive a production build", async () => {
  const { UserError, errorText } = await import("@/lib/user-error");
  // What the browser gets in production: generic text plus the digest.
  const masked = (digest: string) => Object.assign(new Error("An error occurred in the Server Components render."), { digest });
  expect(errorText(masked(new UserError("Settle the cash first").digest), "Could not save")).toBe("Settle the cash first");
  expect(errorText(masked("2061420296"), "Could not save")).toBe("Could not save");
  expect(errorText(new Error("Too large"), "Could not save")).toBe("Too large");

  const bad: string[] = [];
  for (const [glob, pattern] of [
    ["lib/actions/*.ts", /throw new Error\(/],
    ["{app,components}/**/*.tsx", /instanceof Error\s*\?/],
    // UserError is not `=== Error`: this check would hide our own messages.
    ["lib/**/*.ts", /\.constructor\s*[!=]==\s*Error/],
  ] as const) {
    for await (const file of new Bun.Glob(glob).scan(".")) if (pattern.test(await Bun.file(file).text())) bad.push(file);
  }
  expect(bad, "throw UserError in actions and show errorText() (lib/user-error.ts)").toEqual([]);
});

/** A shop-only product is hidden because every public query asks for SOLD_ONLINE; a bare status check would show it. */
test("nothing the public sees asks for published products without the shop-only rule", async () => {
  // Staff screens, the shop's own pages, and in-shop pages may use the status alone.
  const staff = /^(app\/\((admin|outlet|rider|in-shop)\)|app\/api\/admin|components\/(admin|outlet|rider)|lib\/(admin|validation))\/|^lib\/(in-shop|constants)\.ts$|^lib\/actions\/(outlet|products)\.ts$/;
  const bad: string[] = [];
  let customerFiles = 0;
  for await (const file of new Bun.Glob("{app,components,lib}/**/*.{ts,tsx}").scan(".")) {
    if (!/^(app|components|lib)\//.test(file) || staff.test(file)) continue;
    if (file.startsWith("app/(customer)")) customerFiles++;
    const text = await Bun.file(file).text();
    if (/status:\s*(?:"PUBLISHED"|PRODUCT_STATUSES\.PUBLISHED)/.test(text)) bad.push(file);
  }
  expect(customerFiles).toBeGreaterThan(30);
  expect(bad, "use SOLD_ONLINE / soldOnline() from lib/constants.ts").toEqual([]);
});
