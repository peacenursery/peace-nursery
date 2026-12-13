/**
 * Runs first (bun executes test files in lexicographic order).
 *
 * Two jobs: refuse to run against anything that isn't a local dev stack, and
 * warm every route so the rest of the suite can find server actions. The dev
 * server compiles routes on demand and only registers an action in its manifest
 * once the route bundling it has been requested — without this pass, roughly a
 * fifth of the app's actions are simply unresolvable.
 */

import { test, expect, beforeAll, afterAll } from "bun:test";
import { assertSafeTarget, BASE } from "../harness/env";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { actionCount, actionsByFile, loadActions } from "../harness/action";
import { BOGUS_ID, discoverRoutes } from "../harness/routes";
import { pnFetch, fileIp } from "../harness/net";
import { prisma } from "@/lib/prisma";

const IP = fileIp(import.meta.url);
let admin: Actor;

beforeAll(async () => {
  assertSafeTarget();
  admin = await makeActor("warmadmin", "SUPER_ADMIN");
  // First contact with a cold dev server and DB pool: the 5s default is
  // not enough on a slow link, and every other tier allows 60s here too.
}, 60_000);

afterAll(async () => {
  if (admin) await destroyActor(admin);
});

// The first request to a fresh `next dev` compiles the home page, which can
// take well over bun's default 5s; that is cold start, not a down server.
test("dev server is up", async () => {
  const res = await pnFetch("/", { ip: IP });
  expect(res.status).toBe(200);
}, 60_000);

test("database is seeded with roles", async () => {
  const roles = await prisma.role.count();
  expect(roles).toBeGreaterThan(0);
  const superAdmin = await prisma.role.findUnique({ where: { slug: "SUPER_ADMIN" } });
  expect(superAdmin).not.toBeNull();
});

test("harness session authenticates against the real auth stack", async () => {
  // /account is proxy-gated: a signed-out request is a 307 to /auth/login.
  const res = await pnFetch("/account", { cookie: admin.cookie, ip: IP });
  await res.text();
  expect(res.status).toBe(200);
});

test(
  "warm every route so the action manifest is complete",
  async () => {
    const routes = await discoverRoutes();
    const before = actionCount();

    const failures: string[] = [];
    for (const route of routes) {
      // Dynamic routes too, with a made-up id: the 404 still compiles the page
      // and registers its actions (a rider's only load on /rider/deliveries/[id]).
      const url = route.url.replace(/\[[^\]]+\]/g, BOGUS_ID);
      // Warmed as admin: /admin/* would otherwise 307 to login and its actions
      // would never compile.
      const res = await pnFetch(url, { cookie: admin.cookie, ip: IP });
      if (res.status >= 500) failures.push(`${route.url} -> ${res.status}`);
      await res.text();
    }

    const after = Object.keys(loadActions(true)).length;
    console.log(`[preflight] action manifest ${before} -> ${after}, ${actionsByFile().size} source files`);

    // Reported, not asserted — the page tiers diagnose these properly.
    if (failures.length) console.warn(`[preflight] 5xx while warming: ${failures.join(", ")}`);

    expect(after).toBeGreaterThanOrEqual(before);
    expect(after).toBeGreaterThan(100);
  },
  300_000,
);

test("action manifest covers the action modules on disk", async () => {
  const byFile = actionsByFile();
  const actionFiles = [...byFile.keys()].filter((f) => f.startsWith("lib/actions/"));
  console.log(`[preflight] ${actionFiles.length} lib/actions modules reachable, base ${BASE}`);
  expect(actionFiles.length).toBeGreaterThan(15);
});
