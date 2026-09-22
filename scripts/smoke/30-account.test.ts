/**
 * The /account/* tier. Every route sits behind one shared guard
 * (app/(customer)/account/layout.tsx: `if (!session?.user) redirect(...)`),
 * so the anonymous behaviour is uniform. Signed-in rendering has barely been
 * exercised in practice — real failures here are expected and are the point
 * of this file, not a bug in the test.
 *
 * Also covers the IDOR-shaped question: does an authenticated customer who
 * requests another customer's order id get that order back?
 */

import { test, expect, describe, beforeAll, afterAll } from "bun:test";
import { routesIn, BOGUS_ID } from "../harness/routes";
import { renderCheck, explain, hasContent } from "../harness/render";
import { fileIp } from "../harness/net";
import { testId } from "../harness/env";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { prisma } from "@/lib/prisma";

const IP = fileIp(import.meta.url);

let customerA: Actor;
let customerB: Actor;
let bOrderId: string | null = null;

const accountRoutes = await routesIn("account");
const staticRoutes = accountRoutes.filter((r) => !r.dynamic);
const dynamicRoutes = accountRoutes.filter((r) => r.dynamic);

beforeAll(async () => {
  customerA = await makeActor("acctA");
  customerB = await makeActor("acctB");

  const order = await prisma.order.create({
    data: {
      orderNumber: testId("ord"),
      userId: customerB.userId,
      subtotal: 999,
      total: 999,
    },
    select: { id: true },
  });
  bOrderId = order.id;

  // Unlike the full `bun test scripts/smoke` run, this file run alone never
  // goes through 00-preflight's warm-up pass, and that pass only warms
  // static routes anyway (dynamic segments are `continue`d past there too).
  // Every route below is dev-compiled by Turbopack on first hit, which alone
  // can exceed a single test's default 5s timeout — not an app bug, just
  // cold-start cost. Warm every account route here, under one generous hook
  // timeout, so the timed assertions below measure the app, not the compiler.
  for (const route of staticRoutes) {
    await renderCheck(route.url, { cookie: customerA.cookie, ip: IP });
  }
  for (const route of dynamicRoutes) {
    await renderCheck(route.url.replace(/\[[^\]]+\]/, BOGUS_ID), { cookie: customerA.cookie, ip: IP });
  }
}, 90_000);

afterAll(async () => {
  // Order rows on customerB cascade-delete via destroyActor's tickets ->
  // orders -> user ordering (Order.user is Restrict).
  if (customerB) await destroyActor(customerB);
  if (customerA) await destroyActor(customerA);
});

describe("account routes anonymous -> redirect to login", () => {
  for (const route of accountRoutes) {
    test(`${route.url} anonymous redirects to /auth/login`, async () => {
      const r = await renderCheck(route.url, { ip: IP });
      expect(r.kind, explain(r)).toBe("redirect");
      expect(r.kind === "redirect" && r.to.includes("/auth/login"), explain(r)).toBe(true);
    });
  }
});

describe("static account routes signed in -> ok", () => {
  for (const route of staticRoutes) {
    test(`${route.url} signed in as customer renders ok`, async () => {
      const r = await renderCheck(route.url, { cookie: customerA.cookie, ip: IP });

      // /checkout is the one gated route that legitimately refuses a signed-in
      // customer: with an empty cart there is nothing to check out, and the
      // page sends them to /cart. These actors are freshly created and so
      // always have an empty cart. Asserting "ok" here would be asserting a
      // bug.
      if (route.url === "/checkout") {
        expect(r.kind, explain(r)).toBe("redirect");
        expect(r.kind === "redirect" && r.to.includes("/cart"), explain(r)).toBe(true);
        return;
      }

      expect(r.kind, explain(r)).toBe("ok");
      expect(hasContent(r), explain(r)).toBe(true);
    });
  }
});

describe("dynamic account routes signed in — bogus id -> not-found", () => {
  for (const route of dynamicRoutes) {
    const url = route.url.replace(/\[[^\]]+\]/, BOGUS_ID);

    test(
      `${route.url} with bogus id, signed in -> not-found`,
      async () => {
        const r = await renderCheck(url, { cookie: customerA.cookie, ip: IP });
        expect(r.kind, explain(r)).toBe("not-found");
      },
      // 00-preflight only warms static routes — these dynamic segments compile
      // on first hit, and that Turbopack dev compile alone can exceed the
      // default 5s test timeout. Generous budget to avoid a false failure.
      30_000,
    );
  }
});

describe("IDOR — customer A must not see customer B's order", () => {
  test("/account/orders/[B's order id] with A's cookie must not render B's order", async () => {
    expect(bOrderId, "fixture order for customer B was not created in beforeAll").not.toBeNull();
    const r = await renderCheck(`/account/orders/${bOrderId}`, { cookie: customerA.cookie, ip: IP });
    expect(["not-found", "redirect"], explain(r)).toContain(r.kind);
  });

  test(
    "/account/orders/[B's order id]/return with A's cookie must not render B's order",
    async () => {
      expect(bOrderId, "fixture order for customer B was not created in beforeAll").not.toBeNull();
      const r = await renderCheck(`/account/orders/${bOrderId}/return`, { cookie: customerA.cookie, ip: IP });
      expect(["not-found", "redirect"], explain(r)).toContain(r.kind);
    },
    30_000,
  );
});
