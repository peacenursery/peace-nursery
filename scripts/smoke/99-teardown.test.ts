/**
 * Safety net for rows an aborted run left behind — not a tier that asserts
 * behaviour of the app itself. Every other file in scripts/smoke/ namespaces
 * what it creates and cleans up in its own afterAll; this one exists for the
 * run that got Ctrl-C'd, crashed, or --bail'd out before its afterAll ran.
 *
 * Safe to run by hand at any time (`bun test scripts/smoke/99-teardown`):
 * sweepNamespace() only ever touches rows namespaced under NS ("pntest_"),
 * never real data.
 *
 * Because it deletes every pntest_ row in the database, run this file LAST
 * and only once nothing else that owns pntest_ rows is still mid-run — if
 * another suite (this one or a concurrent agent's) is still between its own
 * beforeAll/afterAll, the zero-rows assertion below can legitimately fail on
 * rows that are not garbage, just not yet cleaned up by their owner. That is
 * reported as-is rather than papered over with a weaker assertion.
 */

import { test, expect, afterAll } from "bun:test";
import { sweepNamespace, countNamespaceRows } from "../harness/session";
import { NS } from "../harness/env";
import { prisma } from "@/lib/prisma";

afterAll(async () => {
  await prisma.$disconnect();
});

test("sweepNamespace() clears every pntest_ row, countNamespaceRows() confirms zero", async () => {
  const removed = await sweepNamespace();
  console.log(
    `[teardown] swept users=${removed.users} products=${removed.products} coupons=${removed.coupons}`,
  );

  const remaining = await countNamespaceRows();

  let detail = "";
  if (remaining > 0) {
    const [users, products, coupons] = await Promise.all([
      prisma.user.findMany({ where: { email: { startsWith: NS } }, select: { id: true, email: true } }),
      prisma.product.findMany({ where: { slug: { startsWith: NS } }, select: { id: true, slug: true } }),
      prisma.couponCode.findMany({
        where: { code: { startsWith: NS.toUpperCase() } },
        select: { id: true, code: true },
      }),
    ]);
    detail =
      ` surviving rows -> users: ${users.map((u) => u.email).join(", ") || "none"}; ` +
      `products: ${products.map((p) => p.slug).join(", ") || "none"}; ` +
      `coupons: ${coupons.map((c) => c.code).join(", ") || "none"}. ` +
      `If another suite is mid-run this can be a real race, not garbage — check before assuming a regression.`;
  }

  expect(remaining, `countNamespaceRows() returned ${remaining}, expected 0.${detail}`).toBe(0);
});
