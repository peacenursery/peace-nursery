/**
 * Success-path coverage for the three /api/cron/* scheduler routes.
 *
 * 50-api-contracts.test.ts proves every one of these fails closed without
 * CRON_SECRET (401 for every bad/missing Authorization header). CRON_SECRET
 * is a real secret set in this dev environment's .env, so this file uses it
 * as a genuine `Authorization: Bearer <CRON_SECRET>` and exercises what each
 * route actually DOES to the database on a real run — including running each
 * sweep twice, since a cron scheduler double-firing is the realistic failure
 * mode these need to survive.
 *
 * Every Order/Inventory/PointsLedger/UserPlant row here is created by this
 * file and owned by an actor this file creates. The secret is read only via
 * process.env and is never written into an assertion message or log line.
 */

import { test, expect, describe, beforeAll, afterAll } from "bun:test";
import { pnFetch, bodyOf, fileIp } from "../harness/net";
import { makeActor, destroyActor, type Actor, makeDelivery } from "../harness/session";
import { testId } from "../harness/env";
import { prisma } from "@/lib/prisma";
import { RESERVATION_TIMEOUT_MINUTES } from "@/lib/constants";

const IP = fileIp(import.meta.url);

const CRON_SECRET = process.env.CRON_SECRET;
if (!CRON_SECRET) {
  throw new Error("CRON_SECRET is not set in this environment — cannot run this tier");
}
const AUTH_HEADERS = { authorization: `Bearer ${CRON_SECRET}` };

async function callCron(path: string): Promise<{ status: number; body: unknown }> {
  const res = await pnFetch(path, { method: "POST", ip: IP, headers: AUTH_HEADERS });
  return { status: res.status, body: await bodyOf(res) };
}

// ---------------------------------------------------------------------------
// /api/cron/release-reservations
// ---------------------------------------------------------------------------

describe("/api/cron/release-reservations", () => {
  let actor: Actor;
  let locationId: string;
  const productIds: string[] = [];

  let staleOrderId: string;
  let staleVariantId: string;
  let recentOrderId: string;
  let recentVariantId: string;

  async function makeVariant(): Promise<string> {
    const product = await prisma.product.create({
      data: { name: testId("cron-plant"), slug: testId("cron-plant"), status: "PUBLISHED" },
      select: { id: true },
    });
    productIds.push(product.id);
    const variant = await prisma.productVariant.create({
      data: { productId: product.id, name: "Default", sku: testId("SKU").toUpperCase(), price: 200 },
      select: { id: true },
    });
    return variant.id;
  }

  beforeAll(async () => {
    actor = await makeActor("cronreleaseuser");

    const location = await prisma.outlet.create({
      data: {
        name: testId("cron-loc"),
        slug: testId("cron-loc").toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        status: "ACTIVE",
        addressLine1: "1 Cron Lane",
        city: "Testville",
        state: "TS",
        pincode: "000000",
      },
      select: { id: true },
    });
    locationId = location.id;

    // Stale: created well past RESERVATION_TIMEOUT_MINUTES ago — must be released.
    staleVariantId = await makeVariant();
    await prisma.inventory.create({
      data: { variantId: staleVariantId, outletId: locationId, available: 0, reserved: 4 },
    });
    const staleOrder = await prisma.order.create({
      data: {
        orderNumber: testId("ord").toUpperCase(),
        userId: actor.userId,
        subtotal: 200,
        total: 200,
        status: "PENDING",
        inventoryStatus: "RESERVED",
        createdAt: new Date(Date.now() - (RESERVATION_TIMEOUT_MINUTES + 5) * 60 * 1000),
      },
      select: { id: true },
    });
    staleOrderId = staleOrder.id;
    await prisma.orderStockMovement.create({
      data: {
        orderId: staleOrderId,
        deliveryId: await makeDelivery(staleOrderId, locationId),
        variantId: staleVariantId,
        outletId: locationId,
        quantity: 4,
      },
    });

    // Recent: well inside the window — must NOT be released.
    recentVariantId = await makeVariant();
    await prisma.inventory.create({
      data: { variantId: recentVariantId, outletId: locationId, available: 0, reserved: 2 },
    });
    const recentOrder = await prisma.order.create({
      data: {
        orderNumber: testId("ord").toUpperCase(),
        userId: actor.userId,
        subtotal: 100,
        total: 100,
        status: "PENDING",
        inventoryStatus: "RESERVED",
        createdAt: new Date(Date.now() - 2 * 60 * 1000),
      },
      select: { id: true },
    });
    recentOrderId = recentOrder.id;
    await prisma.orderStockMovement.create({
      data: {
        orderId: recentOrderId,
        deliveryId: await makeDelivery(recentOrderId, locationId),
        variantId: recentVariantId,
        outletId: locationId,
        quantity: 2,
      },
    });
  }, 60_000);

  afterAll(async () => {
    if (actor) await destroyActor(actor); // orders cascade away first
    if (productIds.length) await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    if (locationId) await prisma.outlet.delete({ where: { id: locationId } }).catch(() => {});
  }, 60_000);

  test("releases a stale RESERVED order: stock back to available, order cancelled", async () => {
    const { status, body } = await callCron("/api/cron/release-reservations");
    expect(status, JSON.stringify(body)).toBe(200);

    const order = await prisma.order.findUniqueOrThrow({ where: { id: staleOrderId } });
    expect(order.status).toBe("CANCELLED");
    expect(order.inventoryStatus).toBe("RELEASED");

    const inv = await prisma.inventory.findFirstOrThrow({ where: { variantId: staleVariantId } });
    expect(inv.available).toBe(4);
    expect(inv.reserved).toBe(0);
  });

  test("does not touch a recently-reserved order still inside the window", async () => {
    const order = await prisma.order.findUniqueOrThrow({ where: { id: recentOrderId } });
    expect(order.status).toBe("PENDING");
    expect(order.inventoryStatus).toBe("RESERVED");

    const inv = await prisma.inventory.findFirstOrThrow({ where: { variantId: recentVariantId } });
    expect(inv.available).toBe(0);
    expect(inv.reserved).toBe(2);
  });

  test("running the sweep again is idempotent — no double-release", async () => {
    const { status } = await callCron("/api/cron/release-reservations");
    expect(status).toBe(200);

    const inv = await prisma.inventory.findFirstOrThrow({ where: { variantId: staleVariantId } });
    expect(inv.available, "MONEY BUG CHECK: a second sweep must not re-credit already-released stock").toBe(4);
    expect(inv.reserved).toBe(0);

    const order = await prisma.order.findUniqueOrThrow({ where: { id: staleOrderId } });
    expect(order.status).toBe("CANCELLED");
  });
});

// ---------------------------------------------------------------------------
// /api/cron/expire-points
// ---------------------------------------------------------------------------

describe("/api/cron/expire-points", () => {
  let expiredUser: Actor;
  let freshUser: Actor;
  let expiredLedgerId: string;
  let freshLedgerId: string;

  beforeAll(async () => {
    expiredUser = await makeActor("cronexpireduser");
    freshUser = await makeActor("cronfreshuser");

    const expired = await prisma.pointsLedger.create({
      data: {
        userId: expiredUser.userId,
        delta: 500,
        reason: "EARNED_ORDER",
        expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000), // yesterday
        // Oldest-first ordering in sweepExpiredPoints's take(500) guarantees
        // this row is processed even if the dev DB already has other due
        // batches sitting around.
        createdAt: new Date("2020-01-01T00:00:00Z"),
      },
      select: { id: true },
    });
    expiredLedgerId = expired.id;

    const fresh = await prisma.pointsLedger.create({
      data: {
        userId: freshUser.userId,
        delta: 300,
        reason: "EARNED_ORDER",
        expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // a year out
      },
      select: { id: true },
    });
    freshLedgerId = fresh.id;
  }, 60_000);

  afterAll(async () => {
    if (expiredUser) await destroyActor(expiredUser);
    if (freshUser) await destroyActor(freshUser);
  }, 60_000);

  test("expires a due batch: writes an EXPIRED entry and drops the balance", async () => {
    const { status, body } = await callCron("/api/cron/expire-points");
    expect(status, JSON.stringify(body)).toBe(200);

    const batch = await prisma.pointsLedger.findUniqueOrThrow({ where: { id: expiredLedgerId } });
    expect(batch.expiredAt, "the EARNED_ORDER batch should be marked expired").not.toBeNull();

    const expiredRows = await prisma.pointsLedger.findMany({
      where: { userId: expiredUser.userId, reason: "EXPIRED" },
    });
    expect(expiredRows.length).toBe(1);
    expect(expiredRows[0].delta).toBe(-500);

    const balance = await prisma.pointsLedger.aggregate({
      where: { userId: expiredUser.userId },
      _sum: { delta: true },
    });
    expect(balance._sum.delta).toBe(0);
  });

  test("leaves an unexpired batch untouched", async () => {
    const batch = await prisma.pointsLedger.findUniqueOrThrow({ where: { id: freshLedgerId } });
    expect(batch.expiredAt).toBeNull();

    const balance = await prisma.pointsLedger.aggregate({
      where: { userId: freshUser.userId },
      _sum: { delta: true },
    });
    expect(balance._sum.delta).toBe(300);
  });

  test("running the sweep again is idempotent — no double expiry", async () => {
    const { status } = await callCron("/api/cron/expire-points");
    expect(status).toBe(200);

    const expiredRows = await prisma.pointsLedger.count({
      where: { userId: expiredUser.userId, reason: "EXPIRED" },
    });
    expect(expiredRows, "MONEY BUG CHECK: a second sweep must not expire the same batch twice").toBe(1);

    const balance = await prisma.pointsLedger.aggregate({
      where: { userId: expiredUser.userId },
      _sum: { delta: true },
    });
    expect(balance._sum.delta).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// /api/cron/plant-care
// ---------------------------------------------------------------------------

describe("/api/cron/plant-care", () => {
  let actor: Actor;
  let duePlantId: string;

  beforeAll(async () => {
    actor = await makeActor("cronplantuser");

    const plant = await prisma.userPlant.create({
      data: {
        userId: actor.userId,
        nickname: testId("plant"),
        wateringIntervalDays: 7,
        nextWaterAt: new Date(Date.now() - 24 * 60 * 60 * 1000), // due yesterday
        isArchived: false,
      },
      select: { id: true },
    });
    duePlantId = plant.id;
  }, 60_000);

  afterAll(async () => {
    // UserPlant and Notification both cascade from the user relation.
    if (actor) await destroyActor(actor);
  }, 60_000);

  test("notifies for a due plant and pushes its next-water date forward", async () => {
    const { status, body } = await callCron("/api/cron/plant-care");
    expect(status, JSON.stringify(body)).toBe(200);

    const notification = await prisma.notification.findFirst({
      where: { userId: actor.userId, type: "PLANT_CARE" },
    });
    expect(notification, "expected a PLANT_CARE Notification row for the due plant").not.toBeNull();
    expect(notification?.link).toBe(`/account/plants/${duePlantId}`);

    const plant = await prisma.userPlant.findUniqueOrThrow({ where: { id: duePlantId } });
    expect(plant.nextWaterAt, "nextWaterAt should have been pushed into the future").not.toBeNull();
    expect(plant.nextWaterAt!.getTime()).toBeGreaterThan(Date.now());
  });

  test("running the sweep again does not re-notify a plant that is no longer due", async () => {
    const { status } = await callCron("/api/cron/plant-care");
    expect(status).toBe(200);

    const count = await prisma.notification.count({
      where: { userId: actor.userId, type: "PLANT_CARE" },
    });
    expect(count, "a second sweep must not send a duplicate reminder once nextWaterAt is in the future").toBe(1);
  });
});
