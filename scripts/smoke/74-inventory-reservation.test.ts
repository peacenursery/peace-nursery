/**
 * Stock reservation: the claims lib/inventory-reservation.ts makes about itself.
 *
 * That module's doc comments assert some strong properties — the
 * check-and-decrement is atomic under concurrency, a failed line rolls back
 * every reservation already made for the order, bundles expand and merge, and
 * capture/release are idempotent because verifyPayment and the Razorpay webhook
 * can both fire for the same payment. Each of those is the kind of claim that
 * is true when written and quietly stops being true later, and each one costs
 * either oversold stock or stock locked forever when it breaks.
 *
 * Tested by importing the module directly (see scripts/harness/preload.ts for
 * the `server-only` shim) against real rows, rather than over HTTP: the
 * concurrency case in particular needs two reservations genuinely in flight at
 * once, which a sequential HTTP client cannot produce.
 *
 * Every row here is created by this file, under the pntest_ namespace, on its
 * own product and its own fulfilment locations — it never touches catalogue or
 * stock the shop actually sells.
 */

import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import { prisma } from "@/lib/prisma";
import {
  reserveOrderInventory,
  captureOrderInventory,
  releaseOrderInventory,
  type ReservationLineItem,
} from "@/lib/inventory-reservation";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { testId, NS } from "../harness/env";

let actor: Actor;

// Everything this file creates, for teardown.
const created = {
  productIds: [] as string[],
  variantIds: [] as string[],
  locationIds: [] as string[],
  orderIds: [] as string[],
};

/** Primary location, and a second one to prove multi-location fallback. */
let locA = "";
let locB = "";

async function makeLocation(label: string): Promise<string> {
  const loc = await prisma.fulfilmentLocation.create({
    data: {
      name: testId(label),
      type: "WAREHOUSE",
      addressLine1: "1 Test Row",
      city: "Hazaribagh",
      state: "Jharkhand",
      pincode: "825301",
      isActive: true,
    },
    select: { id: true },
  });
  created.locationIds.push(loc.id);
  return loc.id;
}

/**
 * A product with one variant, stocked at the given locations.
 * `stock` maps locationId -> available units.
 */
async function makeVariant(label: string, stock: Record<string, number>): Promise<string> {
  const slug = testId(label);
  const product = await prisma.product.create({
    data: { name: slug, slug, status: "PUBLISHED" },
    select: { id: true },
  });
  created.productIds.push(product.id);

  const variant = await prisma.productVariant.create({
    data: { productId: product.id, name: "Default", sku: slug.toUpperCase(), price: 100, isActive: true },
    select: { id: true },
  });
  created.variantIds.push(variant.id);

  for (const [fulfilmentLocationId, available] of Object.entries(stock)) {
    await prisma.inventory.create({
      data: { variantId: variant.id, fulfilmentLocationId, available, reserved: 0 },
    });
  }
  return variant.id;
}

/** An order row plus the OrderStockMovement rows capture/release read back. */
async function makeOrder(
  movements: Array<{ variantId: string; fulfilmentLocationId: string; quantity: number }>,
  inventoryStatus: string,
): Promise<string> {
  const order = await prisma.order.create({
    data: {
      orderNumber: testId("ord").toUpperCase(),
      userId: actor.userId,
      subtotal: 100,
      total: 100,
      status: "PENDING",
      inventoryStatus,
      stockMovements: { create: movements },
    },
    select: { id: true },
  });
  created.orderIds.push(order.id);
  return order.id;
}

async function stockOf(variantId: string, locationId: string) {
  const row = await prisma.inventory.findUnique({
    where: { variantId_fulfilmentLocationId: { variantId, fulfilmentLocationId: locationId } },
    select: { available: true, reserved: true },
  });
  return { available: row?.available ?? 0, reserved: row?.reserved ?? 0 };
}

const line = (variantId: string, quantity: number): ReservationLineItem => ({
  variantId,
  quantity,
  productName: `${NS}item`,
});

beforeAll(async () => {
  actor = await makeActor("stock");
  locA = await makeLocation("locA");
  locB = await makeLocation("locB");
});

afterAll(async () => {
  // Order matters: movements and orders reference variants and locations,
  // and OrderItem.variant / OrderStockMovement.variant are Restrict.
  if (created.orderIds.length) {
    await prisma.orderStockMovement.deleteMany({ where: { orderId: { in: created.orderIds } } });
    await prisma.order.deleteMany({ where: { id: { in: created.orderIds } } });
  }
  if (created.variantIds.length) {
    await prisma.inventory.deleteMany({ where: { variantId: { in: created.variantIds } } });
    await prisma.bundleComponent.deleteMany({ where: { bundleVariantId: { in: created.variantIds } } });
  }
  if (created.productIds.length) {
    await prisma.product.deleteMany({ where: { id: { in: created.productIds } } });
  }
  if (created.locationIds.length) {
    await prisma.fulfilmentLocation.deleteMany({ where: { id: { in: created.locationIds } } });
  }
  if (actor) await destroyActor(actor);
});

// ─── Reserve ───────────────────────────────────────────────────────────────

describe("reserveOrderInventory", () => {
  test("moves stock from available to reserved", async () => {
    const v = await makeVariant("reserve", { [locA]: 10 });

    const result = await prisma.$transaction((tx) =>
      reserveOrderInventory(tx, "STANDARD", [line(v, 3)], locA),
    );

    const after = await stockOf(v, locA);
    expect(after.available, "available should drop by the reserved quantity").toBe(7);
    expect(after.reserved, "reserved should rise by the same amount").toBe(3);
    expect(result.movements).toHaveLength(1);
    expect(result.movements[0]).toMatchObject({ variantId: v, fulfilmentLocationId: locA, quantity: 3 });
  });

  test("reserving the exact remaining stock succeeds and leaves zero", async () => {
    const v = await makeVariant("exact", { [locA]: 4 });
    await prisma.$transaction((tx) => reserveOrderInventory(tx, "STANDARD", [line(v, 4)], locA));

    const after = await stockOf(v, locA);
    expect(after.available).toBe(0);
    expect(after.reserved).toBe(4);
  });

  test("refuses to oversell and names the product", async () => {
    const v = await makeVariant("oversell", { [locA]: 2 });

    let message = "";
    try {
      await prisma.$transaction((tx) => reserveOrderInventory(tx, "STANDARD", [line(v, 3)], locA));
    } catch (err) {
      message = (err as Error).message;
    }

    expect(message, "expected a refusal naming the product").toContain(`${NS}item`);
    const after = await stockOf(v, locA);
    expect(after.available, "stock must be untouched after a refusal").toBe(2);
    expect(after.reserved).toBe(0);
  });

  test("a failing line rolls back the lines already reserved for that order", async () => {
    // The documented guarantee: no partial reservation. The first line is
    // satisfiable, the second is not, so the whole transaction must unwind —
    // otherwise the first product is held for an order that never exists.
    const ok = await makeVariant("rollbackok", { [locA]: 10 });
    const bad = await makeVariant("rollbackbad", { [locA]: 1 });

    let threw = false;
    try {
      await prisma.$transaction((tx) =>
        reserveOrderInventory(tx, "STANDARD", [line(ok, 2), line(bad, 5)], locA),
      );
    } catch {
      threw = true;
    }

    expect(threw, "the unsatisfiable line should have thrown").toBe(true);

    const okAfter = await stockOf(ok, locA);
    expect(okAfter.available, "the satisfiable line must have been rolled back, not left reserved").toBe(10);
    expect(okAfter.reserved).toBe(0);
  });

  test("QUICK draws only from the zone's location, never a fallback", async () => {
    // Stock exists at locB, but a QUICK order promised against locA must not
    // silently ship from somewhere the customer was never quoted.
    const v = await makeVariant("quickonly", { [locA]: 0, [locB]: 50 });

    let threw = false;
    try {
      await prisma.$transaction((tx) => reserveOrderInventory(tx, "QUICK", [line(v, 1)], locA));
    } catch {
      threw = true;
    }

    expect(threw, "QUICK should refuse rather than fall back to another location").toBe(true);
    expect((await stockOf(v, locB)).available, "the other location must be untouched").toBe(50);
  });

  test("QUICK with no zone location refuses", async () => {
    const v = await makeVariant("quicknoloc", { [locA]: 5 });
    let threw = false;
    try {
      await prisma.$transaction((tx) => reserveOrderInventory(tx, "QUICK", [line(v, 1)], undefined));
    } catch {
      threw = true;
    }
    expect(threw).toBe(true);
  });

  test("STANDARD falls back to another location when the preferred one is short", async () => {
    const v = await makeVariant("fallback", { [locA]: 0, [locB]: 9 });

    const result = await prisma.$transaction((tx) =>
      reserveOrderInventory(tx, "STANDARD", [line(v, 4)], locA),
    );

    expect(result.movements[0]?.fulfilmentLocationId, "should have sourced from the stocked location").toBe(locB);
    expect((await stockOf(v, locB)).reserved).toBe(4);
  });

  test("two concurrent reservations for the last unit: exactly one wins", async () => {
    // The core atomicity claim. Each reservation is a conditional UPDATE
    // ("WHERE available >= quantity"), so the check and the decrement happen
    // in one statement. A read-then-write would let both callers observe
    // available=1 and both succeed, overselling the last plant on the shelf.
    const v = await makeVariant("race", { [locA]: 1 });

    const attempt = () =>
      prisma
        .$transaction((tx) => reserveOrderInventory(tx, "STANDARD", [line(v, 1)], locA))
        .then(() => "ok" as const)
        .catch(() => "refused" as const);

    const results = await Promise.all([attempt(), attempt()]);
    const wins = results.filter((r) => r === "ok").length;

    const after = await stockOf(v, locA);
    expect(
      wins,
      `exactly one reservation should win; got ${wins} (available=${after.available}, reserved=${after.reserved})`,
    ).toBe(1);
    expect(after.available, "available must never go negative").toBe(0);
    expect(after.reserved).toBe(1);
  });

  test("ten concurrent reservations against five units oversell nothing", async () => {
    const v = await makeVariant("race10", { [locA]: 5 });

    const attempt = () =>
      prisma
        .$transaction((tx) => reserveOrderInventory(tx, "STANDARD", [line(v, 1)], locA))
        .then(() => "ok" as const)
        .catch(() => "refused" as const);

    const results = await Promise.all(Array.from({ length: 10 }, attempt));
    const wins = results.filter((r) => r === "ok").length;
    const after = await stockOf(v, locA);

    expect(wins, `expected 5 winners, got ${wins}`).toBe(5);
    expect(after.available, "available must never go negative").toBe(0);
    expect(after.reserved).toBe(5);
  });
});

// ─── Bundles ───────────────────────────────────────────────────────────────

describe("bundle expansion", () => {
  test("a bundle reserves its components, and shared components merge", async () => {
    // Two bundles sharing a component must reserve that component once for the
    // combined quantity — reserving it twice races the same shelf against
    // itself and can refuse an order there was stock for.
    const pot = await makeVariant("bundlepot", { [locA]: 20 });
    const soil = await makeVariant("bundlesoil", { [locA]: 20 });

    const bundleSlug = testId("bundle");
    const bundleProduct = await prisma.product.create({
      data: { name: bundleSlug, slug: bundleSlug, status: "PUBLISHED" },
      select: { id: true },
    });
    created.productIds.push(bundleProduct.id);

    const bundle = await prisma.productVariant.create({
      data: {
        productId: bundleProduct.id,
        name: "Bundle",
        sku: bundleSlug.toUpperCase(),
        price: 500,
        isActive: true,
        isBundle: true,
        bundleComponents: {
          create: [
            { componentVariantId: pot, quantity: 1 },
            { componentVariantId: soil, quantity: 2 },
          ],
        },
      },
      select: { id: true },
    });
    created.variantIds.push(bundle.id);

    // 3 bundles: 3 pots, 6 soil. Plus a standalone soil line of 2 -> 8 soil.
    const result = await prisma.$transaction((tx) =>
      reserveOrderInventory(tx, "STANDARD", [line(bundle.id, 3), line(soil, 2)], locA),
    );

    expect((await stockOf(pot, locA)).reserved, "3 bundles x 1 pot").toBe(3);
    expect((await stockOf(soil, locA)).reserved, "3 bundles x 2 soil, plus a standalone 2").toBe(8);

    // The bundle variant itself holds no stock and must not appear as a movement.
    const bundleMovements = result.movements.filter((m) => m.variantId === bundle.id);
    expect(bundleMovements, "a bundle variant has no Inventory row and must not be moved").toHaveLength(0);

    // Shared component merged into ONE movement, not two competing ones.
    const soilMovements = result.movements.filter((m) => m.variantId === soil);
    expect(soilMovements, "the shared component should merge into a single movement").toHaveLength(1);
    expect(soilMovements[0]?.quantity).toBe(8);
  });
});

// ─── Capture and release ───────────────────────────────────────────────────

describe("captureOrderInventory", () => {
  test("sells reserved stock and is idempotent", async () => {
    const v = await makeVariant("capture", { [locA]: 10 });
    await prisma.$transaction((tx) => reserveOrderInventory(tx, "STANDARD", [line(v, 3)], locA));
    const orderId = await makeOrder([{ variantId: v, fulfilmentLocationId: locA, quantity: 3 }], "RESERVED");

    await captureOrderInventory(orderId);
    const once = await stockOf(v, locA);
    expect(once.reserved, "capture should consume the reservation").toBe(0);
    expect(once.available, "available was already decremented at reservation time").toBe(7);

    // verifyPayment and the webhook can both fire for one payment.
    await captureOrderInventory(orderId);
    const twice = await stockOf(v, locA);
    expect(twice, "a second capture must change nothing").toEqual(once);
  });
});

describe("releaseOrderInventory", () => {
  test("returns reserved stock to available and is idempotent", async () => {
    const v = await makeVariant("release", { [locA]: 10 });
    await prisma.$transaction((tx) => reserveOrderInventory(tx, "STANDARD", [line(v, 4)], locA));
    const orderId = await makeOrder([{ variantId: v, fulfilmentLocationId: locA, quantity: 4 }], "RESERVED");

    await releaseOrderInventory(orderId);
    const once = await stockOf(v, locA);
    expect(once.available, "released stock should be sellable again").toBe(10);
    expect(once.reserved).toBe(0);

    await releaseOrderInventory(orderId);
    const twice = await stockOf(v, locA);
    expect(twice, "a second release must not credit the stock twice").toEqual(once);
  });

  test("releasing a CAPTURED order returns the stock to available", async () => {
    // A paid order being cancelled: the stock already left `reserved`, so it
    // has to come back straight into `available`.
    const v = await makeVariant("releasecaptured", { [locA]: 10 });
    await prisma.$transaction((tx) => reserveOrderInventory(tx, "STANDARD", [line(v, 2)], locA));
    const orderId = await makeOrder([{ variantId: v, fulfilmentLocationId: locA, quantity: 2 }], "RESERVED");

    await captureOrderInventory(orderId);
    expect((await stockOf(v, locA)).available).toBe(8);

    await releaseOrderInventory(orderId);
    const after = await stockOf(v, locA);
    expect(after.available, "a cancelled paid order should put stock back on the shelf").toBe(10);
    expect(after.reserved).toBe(0);
  });

  test("releasing an order that never reserved anything is a no-op", async () => {
    const v = await makeVariant("releasenone", { [locA]: 6 });
    const orderId = await makeOrder([], "RELEASED");

    await releaseOrderInventory(orderId);
    expect(await stockOf(v, locA)).toEqual({ available: 6, reserved: 0 });
  });
});
