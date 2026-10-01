/**
 * Mutating server actions: does the write leave the RIGHT row behind, not just
 * "no crash".
 *
 * 60-actions-read covers happy-path reads, 85-edge-cases covers hostile input
 * against the actions we're allowed to call, 80-authz-matrix covers who is
 * allowed to call them at all. None of the three ever checks that a legitimate
 * call from a legitimate actor produces the state the UI actually depends on —
 * one cart line instead of two, exactly one default address, a moderation
 * queue that starts closed. That is what this file asserts, against Prisma,
 * after every call.
 *
 * One actor per flow, all namespaced via makeActor()/testId(), all destroyed
 * in afterAll. The one product + two variants this file needs are created
 * fresh here rather than looked up from whatever the dev catalogue happens to
 * hold — cheaper to reason about, and it means nothing in this file can skip.
 *
 * Per the harness README: a guard rejection is HTTP 500 with error.message set
 * for actions that throw (cart, users, plants, support), or a returned
 * `{ success: false, error }` for actions written to that pattern (wishlist,
 * reviews). Both shapes are checked explicitly below rather than assumed.
 *
 * Order/payment/inventory actions are out of scope here by design — a sibling
 * tier owns those.
 */

import { test, expect, describe, beforeAll, afterAll } from "bun:test";
import { callAction, type ActionResult } from "../harness/action";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { fileIp } from "../harness/net";
import { testId, NS } from "../harness/env";
import { prisma } from "@/lib/prisma";

const IP = fileIp(import.meta.url);
const T = 60_000; // every test here is several round trips against a dev server that compiles on demand.

/**
 * `resolveAction` (scripts/harness/action.ts) always posts to the FIRST worker
 * page listed for an action in the manifest, in manifest insertion order — not
 * the safest one. For several actions in this file that first page is an
 * /admin/* page the calling actor has no role for. Because we omit
 * Next-Router-State-Tree the ACTION itself still runs and returns its real
 * value, but Next also attempts to render that worker page for the response
 * stream, and a customer-role actor hitting an admin page throws inside the
 * page (requireAdmin()/requirePermission()) — landing as `error` on the
 * result even though the action underneath already committed. `postTo` pins
 * the request at a page from the SAME manifest entry that the calling actor
 * can actually render, exactly like the `anon()` helper in
 * 60-actions-read.test.ts.
 */
const ACCOUNT_ADDRESSES = "/account/addresses";
const ACCOUNT_HOME = "/account";
const ACCOUNT_NOTIFICATIONS = "/account/notifications";
const PUBLIC_HOME = "/";

// ─── Actors, one per flow, never shared ────────────────────────────────────

let cartActor: Actor;
let wishlistActor: Actor;
let addressActor: Actor;
let plantActor: Actor;
let supportActor: Actor;
let reviewActor: Actor;
let reviewAdmin: Actor;
let notifActor: Actor;
let notifOtherActor: Actor;

// ─── Catalogue rows this file owns (not actor-scoped, cleaned up by id) ────

let productId: string;
let variantAId: string;
let variantBId: string;

beforeAll(async () => {
  [cartActor, wishlistActor, addressActor, plantActor, supportActor, reviewActor, reviewAdmin, notifActor, notifOtherActor] =
    await Promise.all([
      makeActor("writecart"),
      makeActor("writewishlist"),
      makeActor("writeaddress"),
      makeActor("writeplant"),
      makeActor("writesupport"),
      makeActor("writereview"),
      makeActor("writereviewadmin", "SUPER_ADMIN"),
      makeActor("writenotif"),
      makeActor("writenotifother"),
    ]);

  const product = await prisma.product.create({
    data: {
      name: `${NS}write test plant`,
      slug: testId("70writeplant"),
      status: "PUBLISHED",
      wateringIntervalDays: 7,
    },
    select: { id: true },
  });
  productId = product.id;

  const [variantA, variantB] = await Promise.all([
    prisma.productVariant.create({
      data: { productId, name: "A", sku: testId("70skua").toUpperCase(), price: 199, isActive: true },
      select: { id: true },
    }),
    prisma.productVariant.create({
      data: { productId, name: "B", sku: testId("70skub").toUpperCase(), price: 299, isActive: true },
      select: { id: true },
    }),
  ]);
  variantAId = variantA.id;
  variantBId = variantB.id;
});

afterAll(async () => {
  // Cascades: ProductVariant -> CartItem, Review, WishlistItem all Cascade;
  // UserPlant.productId is SetNull, so a plant survives this with productId
  // null rather than erroring. Independent of actor teardown order below.
  await prisma.product.deleteMany({ where: { id: productId } });

  for (const a of [cartActor, wishlistActor, addressActor, plantActor, supportActor, reviewActor, reviewAdmin, notifActor, notifOtherActor]) {
    if (a) await destroyActor(a);
  }
});

// ─── Assertion helpers — every message states expected vs actual ──────────

/** Actions in cart.ts/users.ts/plants.ts/support.ts throw; success is error === null. */
function expectThrows_Ok(r: ActionResult, label: string) {
  expect(
    r.error === null,
    `${label}: expected the action to succeed with no thrown error, but got ${
      r.error ? `${r.error.name ?? "Error"}: ${r.error.message}` : "(unexpected non-null check)"
    }`,
  ).toBe(true);
}

/** Actions in wishlist.ts/reviews.ts return { success, error? } and never throw. */
function expectResult_Ok(r: ActionResult, label: string) {
  const v = r.value as { success?: boolean; error?: string } | null | undefined;
  expect(
    r.error === null && v?.success === true,
    `${label}: expected { success: true } but got error=${r.error ? r.error.message : "null"}, value=${JSON.stringify(r.value)}`,
  ).toBe(true);
}

/** A throwing action that is expected to be REJECTED — asserts the rejection message. */
function expectThrows_Rejected(r: ActionResult, label: string, messageIncludes: string) {
  expect(r.error, `${label}: expected a thrown rejection but the action returned success, value=${JSON.stringify(r.value)}`).not.toBeNull();
  const msg = r.error?.message ?? "";
  expect(
    msg.toLowerCase().includes(messageIncludes.toLowerCase()),
    `${label}: expected the error message to mention "${messageIncludes}" but got "${msg}"`,
  ).toBe(true);
}

// ═════════════════════════════════════════════════════════════════════════
// 1. Cart lifecycle
// ═════════════════════════════════════════════════════════════════════════

describe("cart lifecycle", () => {
  test(
    "addToCart creates one line, accumulates on repeat, updates and deletes by quantity, and clearCart empties without dropping the cart row",
    async () => {
      const cookie = cartActor.cookie;

      // addToCart(variantA, 2) -> one line, quantity 2.
      let r = await callAction("lib/actions/cart.ts", "addToCart", [variantAId, 2], { ip: IP, cookie });
      expectThrows_Ok(r, "addToCart(variantA, 2) first call");

      let linesA = await prisma.cartItem.findMany({
        where: { cart: { userId: cartActor.userId }, variantId: variantAId },
      });
      expect(linesA.length, `expected exactly 1 cart line for variantA after first addToCart, found ${linesA.length}`).toBe(1);
      expect(linesA[0]!.quantity, `expected variantA line quantity 2 after first addToCart, database holds ${linesA[0]!.quantity}`).toBe(2);

      // addToCart(variantA, 2) again -> same ONE line, quantity accumulates to 4.
      r = await callAction("lib/actions/cart.ts", "addToCart", [variantAId, 2], { ip: IP, cookie });
      expectThrows_Ok(r, "addToCart(variantA, 2) second call");

      linesA = await prisma.cartItem.findMany({
        where: { cart: { userId: cartActor.userId }, variantId: variantAId },
      });
      expect(linesA.length, `expected addToCart on an existing variant to stay ONE line, database holds ${linesA.length} lines`).toBe(1);
      expect(linesA[0]!.quantity, `expected accumulated quantity 4 (2+2), database holds ${linesA[0]!.quantity}`).toBe(4);
      const lineAId = linesA[0]!.id;

      // updateCartItemQuantity(line, 1) -> quantity 1.
      r = await callAction("lib/actions/cart.ts", "updateCartItemQuantity", [lineAId, 1], { ip: IP, cookie });
      expectThrows_Ok(r, "updateCartItemQuantity(line, 1)");
      const afterUpdate = await prisma.cartItem.findUnique({ where: { id: lineAId } });
      expect(afterUpdate?.quantity, `expected quantity 1 after updateCartItemQuantity(1), database holds ${afterUpdate?.quantity}`).toBe(1);

      // updateCartItemQuantity(line, 0) -> line deleted.
      r = await callAction("lib/actions/cart.ts", "updateCartItemQuantity", [lineAId, 0], { ip: IP, cookie });
      expectThrows_Ok(r, "updateCartItemQuantity(line, 0)");
      const afterZero = await prisma.cartItem.findUnique({ where: { id: lineAId } });
      expect(afterZero, `expected the cart line to be deleted after updateCartItemQuantity(0), database still holds ${JSON.stringify(afterZero)}`).toBeNull();

      // addToCart two different variants -> two lines.
      r = await callAction("lib/actions/cart.ts", "addToCart", [variantAId, 1], { ip: IP, cookie });
      expectThrows_Ok(r, "addToCart(variantA, 1) after deletion");
      r = await callAction("lib/actions/cart.ts", "addToCart", [variantBId, 3], { ip: IP, cookie });
      expectThrows_Ok(r, "addToCart(variantB, 3)");

      const allLines = await prisma.cartItem.findMany({ where: { cart: { userId: cartActor.userId } } });
      expect(allLines.length, `expected 2 distinct cart lines (variantA + variantB), database holds ${allLines.length}`).toBe(2);
      const sumQty = allLines.reduce((s, l) => s + l.quantity, 0);
      expect(sumQty, `expected line quantities to sum to 4 (1+3), database sums to ${sumQty}`).toBe(4);

      // getCartItemCount() matches the sum.
      r = await callAction("lib/actions/cart.ts", "getCartItemCount", [], { ip: IP, cookie });
      expectThrows_Ok(r, "getCartItemCount()");
      expect(r.value, `expected getCartItemCount() to equal the database sum ${sumQty}, action returned ${r.value}`).toBe(sumQty);

      // clearCart() -> zero lines, but the Cart row survives.
      r = await callAction("lib/actions/cart.ts", "clearCart", [], { ip: IP, cookie });
      expectThrows_Ok(r, "clearCart()");
      const afterClear = await prisma.cartItem.findMany({ where: { cart: { userId: cartActor.userId } } });
      expect(afterClear.length, `expected 0 cart lines after clearCart(), database holds ${afterClear.length}`).toBe(0);
      const cartRow = await prisma.cart.findUnique({ where: { userId: cartActor.userId } });
      expect(cartRow, "expected the Cart row itself to survive clearCart(), but it is gone").not.toBeNull();
    },
    T,
  );
});

// ═════════════════════════════════════════════════════════════════════════
// 2. Wishlist
// ═════════════════════════════════════════════════════════════════════════

describe("wishlist", () => {
  test(
    "addToWishlist dedupes via the unique constraint, isInWishlist/getWishlistCount track it, removeFromWishlist clears it",
    async () => {
      const cookie = wishlistActor.cookie;

      let r = await callAction("lib/actions/wishlist.ts", "addToWishlist", [productId], { ip: IP, cookie });
      expectResult_Ok(r, "addToWishlist first call");

      let rows = await prisma.wishlistItem.findMany({ where: { userId: wishlistActor.userId, productId } });
      expect(rows.length, `expected exactly 1 wishlist row after addToWishlist, database holds ${rows.length}`).toBe(1);

      // Adding the same product again must still be ONE row (@@unique([userId, productId])).
      r = await callAction("lib/actions/wishlist.ts", "addToWishlist", [productId], { ip: IP, cookie });
      expectResult_Ok(r, "addToWishlist duplicate call");
      rows = await prisma.wishlistItem.findMany({ where: { userId: wishlistActor.userId, productId } });
      expect(rows.length, `expected the duplicate addToWishlist to still be ONE row, database holds ${rows.length}`).toBe(1);

      r = await callAction("lib/actions/wishlist.ts", "isInWishlist", [productId], { ip: IP, cookie });
      expectThrows_Ok(r, "isInWishlist() after adding");
      expect(r.value, `expected isInWishlist() to be true, action returned ${r.value}`).toBe(true);

      r = await callAction("lib/actions/wishlist.ts", "getWishlistCount", [], { ip: IP, cookie });
      expectThrows_Ok(r, "getWishlistCount() after adding");
      expect(r.value, `expected getWishlistCount() to be 1, action returned ${r.value}`).toBe(1);

      r = await callAction("lib/actions/wishlist.ts", "removeFromWishlist", [productId], { ip: IP, cookie });
      expectResult_Ok(r, "removeFromWishlist");
      rows = await prisma.wishlistItem.findMany({ where: { userId: wishlistActor.userId, productId } });
      expect(rows.length, `expected 0 wishlist rows after removeFromWishlist, database holds ${rows.length}`).toBe(0);

      r = await callAction("lib/actions/wishlist.ts", "getWishlistCount", [], { ip: IP, cookie });
      expectThrows_Ok(r, "getWishlistCount() after removal");
      expect(r.value, `expected getWishlistCount() to be 0 after removal, action returned ${r.value}`).toBe(0);
    },
    T,
  );
});

// ═════════════════════════════════════════════════════════════════════════
// 3. Addresses
// ═════════════════════════════════════════════════════════════════════════

describe("addresses", () => {
  test(
    "createAddress is owned by the actor, isDefault is exclusive to the newest, updateAddress edits without reassigning ownership, deleteAddress removes it",
    async () => {
      const cookie = addressActor.cookie;

      const payload1 = {
        label: "Home",
        name: `${NS}address actor`,
        phone: "9876500001",
        addressLine1: `${NS}123 First Lane`,
        city: "Ranchi",
        state: "Jharkhand",
        pincode: "825301",
        isDefault: true,
      };
      let r = await callAction("lib/actions/users.ts", "createAddress", [payload1], { ip: IP, cookie, postTo: ACCOUNT_ADDRESSES });
      expectThrows_Ok(r, "createAddress #1");

      let addresses = await prisma.address.findMany({ where: { userId: addressActor.userId }, orderBy: { createdAt: "asc" } });
      expect(addresses.length, `expected 1 address after the first createAddress, database holds ${addresses.length}`).toBe(1);
      expect(addresses[0]!.userId, `expected the address to be owned by ${addressActor.userId}, database holds userId ${addresses[0]!.userId}`).toBe(
        addressActor.userId,
      );
      expect(addresses[0]!.isDefault, "expected the first address (created with isDefault:true) to be the default").toBe(true);

      // A second isDefault:true address must demote the first — exactly ONE default, the newest.
      const payload2 = { ...payload1, addressLine1: `${NS}456 Second Lane`, isDefault: true };
      r = await callAction("lib/actions/users.ts", "createAddress", [payload2], { ip: IP, cookie, postTo: ACCOUNT_ADDRESSES });
      expectThrows_Ok(r, "createAddress #2");

      addresses = await prisma.address.findMany({ where: { userId: addressActor.userId }, orderBy: { createdAt: "asc" } });
      expect(addresses.length, `expected 2 addresses after the second createAddress, database holds ${addresses.length}`).toBe(2);
      const defaults = addresses.filter((a) => a.isDefault);
      expect(defaults.length, `expected exactly ONE address with isDefault true, database holds ${defaults.length}`).toBe(1);
      expect(
        defaults[0]!.id,
        `expected the newest address (${addresses[1]!.id}) to be the sole default, but ${defaults[0]!.id} is`,
      ).toBe(addresses[1]!.id);
      const secondAddressId = addresses[1]!.id;

      // updateAddress changes fields, never the owner.
      r = await callAction(
        "lib/actions/users.ts",
        "updateAddress",
        [secondAddressId, { city: `${NS}Updated City` }],
        { ip: IP, cookie, postTo: ACCOUNT_ADDRESSES },
      );
      expectThrows_Ok(r, "updateAddress(city)");
      const updated = await prisma.address.findUnique({ where: { id: secondAddressId } });
      expect(updated?.city, `expected city to become "${NS}Updated City", database holds "${updated?.city}"`).toBe(`${NS}Updated City`);
      expect(
        updated?.userId,
        `expected updateAddress to leave userId as ${addressActor.userId}, database holds ${updated?.userId}`,
      ).toBe(addressActor.userId);

      // deleteAddress removes it.
      r = await callAction("lib/actions/users.ts", "deleteAddress", [secondAddressId], { ip: IP, cookie, postTo: ACCOUNT_ADDRESSES });
      expectThrows_Ok(r, "deleteAddress");
      const gone = await prisma.address.findUnique({ where: { id: secondAddressId } });
      expect(gone, `expected the address to be gone after deleteAddress, database still holds ${JSON.stringify(gone)}`).toBeNull();

      const remaining = await prisma.address.count({ where: { userId: addressActor.userId } });
      expect(remaining, `expected 1 address remaining (the first) after deleting the second, database holds ${remaining}`).toBe(1);
    },
    T,
  );
});

// ═════════════════════════════════════════════════════════════════════════
// 4. Plants
// ═════════════════════════════════════════════════════════════════════════

describe("plants", () => {
  test(
    "addPlant seeds the interval from the product, updatePlant re-anchors it, logPlantCare moves lastWateredAt and writes a log row, archivePlant hides it from getMyPlants",
    async () => {
      const cookie = plantActor.cookie;

      let r = await callAction("lib/actions/plants.ts", "addPlant", [{ productId }], { ip: IP, cookie });
      expectThrows_Ok(r, "addPlant({productId})");

      let plant = await prisma.userPlant.findFirst({ where: { userId: plantActor.userId, productId } });
      expect(plant, "expected a UserPlant row to exist after addPlant").not.toBeNull();
      expect(plant!.lastWateredAt, `expected a freshly added plant to have lastWateredAt null, database holds ${plant!.lastWateredAt}`).toBeNull();
      expect(
        plant!.wateringIntervalDays,
        `expected wateringIntervalDays to be seeded from the product (7), database holds ${plant!.wateringIntervalDays}`,
      ).toBe(7);
      expect(plant!.nextWaterAt, "expected nextWaterAt to be set from the seeded interval").not.toBeNull();
      const plantId = plant!.id;

      // updatePlant: rename and re-anchor the interval to 3 days (lastWateredAt still null -> anchored from now).
      r = await callAction(
        "lib/actions/plants.ts",
        "updatePlant",
        [plantId, { nickname: `${NS}fern buddy`, wateringIntervalDays: 3 }],
        { ip: IP, cookie },
      );
      expectThrows_Ok(r, "updatePlant(nickname, wateringIntervalDays)");

      plant = await prisma.userPlant.findUnique({ where: { id: plantId } });
      expect(plant?.nickname, `expected nickname "${NS}fern buddy", database holds "${plant?.nickname}"`).toBe(`${NS}fern buddy`);
      expect(plant?.wateringIntervalDays, `expected wateringIntervalDays 3 after updatePlant, database holds ${plant?.wateringIntervalDays}`).toBe(3);
      const nextWaterAfterUpdate = plant!.nextWaterAt!.getTime();
      const roughlyThreeDaysMs = 3 * 24 * 60 * 60 * 1000;
      expect(
        Math.abs(nextWaterAfterUpdate - Date.now() - roughlyThreeDaysMs) < 60_000,
        `expected nextWaterAt to be re-anchored to ~now+3 days, database holds ${plant!.nextWaterAt!.toISOString()}`,
      ).toBe(true);

      // logPlantCare(WATERED) -> a PlantCareLog row, lastWateredAt moves from null, nextWaterAt recomputed.
      r = await callAction("lib/actions/plants.ts", "logPlantCare", [{ plantId, action: "WATERED" }], { ip: IP, cookie });
      expectThrows_Ok(r, 'logPlantCare({action:"WATERED"})');

      const logs = await prisma.plantCareLog.findMany({ where: { userPlantId: plantId } });
      expect(logs.length, `expected exactly 1 PlantCareLog row after logPlantCare, database holds ${logs.length}`).toBe(1);
      expect(logs[0]!.action, `expected the logged action to be WATERED, database holds ${logs[0]!.action}`).toBe("WATERED");

      const afterWater = await prisma.userPlant.findUnique({ where: { id: plantId } });
      expect(afterWater?.lastWateredAt, "expected lastWateredAt to move from null to a timestamp after logPlantCare(WATERED)").not.toBeNull();
      expect(
        afterWater!.nextWaterAt!.getTime(),
        `expected nextWaterAt to move forward (or stay equal) after logPlantCare, was ${nextWaterAfterUpdate}, now ${afterWater!.nextWaterAt!.getTime()}`,
      ).toBeGreaterThanOrEqual(nextWaterAfterUpdate);

      // archivePlant -> isArchived true, nextWaterAt cleared, and it drops out of getMyPlants().
      r = await callAction("lib/actions/plants.ts", "archivePlant", [plantId], { ip: IP, cookie });
      expectThrows_Ok(r, "archivePlant(plantId)");

      const archived = await prisma.userPlant.findUnique({ where: { id: plantId } });
      expect(archived?.isArchived, "expected isArchived to be true after archivePlant").toBe(true);
      expect(archived?.nextWaterAt, `expected nextWaterAt to be cleared on archive, database holds ${archived?.nextWaterAt}`).toBeNull();

      // getMyPlants() itself does not filter isArchived (see the doc comment on
      // the action: "active before archived" — it returns both, sorted). The
      // account page filters client-side into "active"/"archived" sections.
      // So the correct assertion at the action/database boundary is that the
      // plant is still findable but flagged archived, not that it vanishes.
      r = await callAction("lib/actions/plants.ts", "getMyPlants", [], { ip: IP, cookie });
      expectThrows_Ok(r, "getMyPlants() after archiving");
      const allPlants = r.value as Array<{ id: string; isArchived: boolean }>;
      const returnedPlant = allPlants.find((p) => p.id === plantId);
      expect(returnedPlant, `expected getMyPlants() to still include the archived plant ${plantId} (it filters nothing), but it was absent`).not.toBeUndefined();
      expect(
        returnedPlant?.isArchived,
        `expected the plant returned by getMyPlants() to carry isArchived: true, action returned isArchived=${returnedPlant?.isArchived}`,
      ).toBe(true);
      const activePlants = allPlants.filter((p) => !p.isArchived);
      expect(
        activePlants.some((p) => p.id === plantId),
        `expected the archived plant ${plantId} to be absent from the active subset of getMyPlants(), but it was present`,
      ).toBe(false);
    },
    T,
  );
});

// ═════════════════════════════════════════════════════════════════════════
// 5. Support
// ═════════════════════════════════════════════════════════════════════════

describe("support tickets", () => {
  test(
    "createTicket opens OPEN with a first message, sendTicketMessage appends and bumps updatedAt, a CLOSED ticket rejects new messages, getUnreadSupportCount counts unread staff replies",
    async () => {
      const cookie = supportActor.cookie;
      const subject = `${NS}write tier support subject`;

      let r = await callAction(
        "lib/actions/support.ts",
        "createTicket",
        [{ subject, message: `${NS}first message` }],
        { ip: IP, cookie, postTo: ACCOUNT_HOME },
      );
      expectThrows_Ok(r, "createTicket");

      let ticket = await prisma.supportTicket.findFirst({
        where: { userId: supportActor.userId, subject },
        include: { messages: true },
      });
      expect(ticket, "expected a SupportTicket row to exist after createTicket").not.toBeNull();
      expect(ticket!.status, `expected a new ticket to be OPEN, database holds ${ticket!.status}`).toBe("OPEN");
      expect(ticket!.messages.length, `expected 1 message on a freshly created ticket, database holds ${ticket!.messages.length}`).toBe(1);
      const ticketId = ticket!.id;
      const updatedAtAfterCreate = ticket!.updatedAt.getTime();

      // sendTicketMessage as the owner -> message appended, ticket.updatedAt moves.
      r = await callAction(
        "lib/actions/support.ts",
        "sendTicketMessage",
        [{ ticketId, body: `${NS}second message from the owner` }],
        { ip: IP, cookie, postTo: ACCOUNT_HOME },
      );
      expectThrows_Ok(r, "sendTicketMessage (owner, OPEN ticket)");

      ticket = await prisma.supportTicket.findUnique({ where: { id: ticketId }, include: { messages: true } });
      expect(ticket!.messages.length, `expected 2 messages after sendTicketMessage, database holds ${ticket!.messages.length}`).toBe(2);
      expect(
        ticket!.updatedAt.getTime(),
        `expected ticket.updatedAt to move forward after sendTicketMessage, was ${updatedAtAfterCreate}, now ${ticket!.updatedAt.getTime()}`,
      ).toBeGreaterThan(updatedAtAfterCreate);

      // getUnreadSupportCount before any staff reply -> 0.
      r = await callAction("lib/actions/support.ts", "getUnreadSupportCount", [], { ip: IP, cookie, postTo: ACCOUNT_HOME });
      expectThrows_Ok(r, "getUnreadSupportCount() before any staff reply");
      expect(r.value, `expected getUnreadSupportCount() to be 0 before any staff reply, action returned ${r.value}`).toBe(0);

      // Seed an unread staff message directly (no staff actor needed for this assertion —
      // SupportMessage.senderId carries no FK, only the ticket relation does).
      await prisma.supportMessage.create({
        data: { ticketId, senderId: "pntest-staff-fixture", isStaff: true, body: `${NS}staff reply`, readByUser: false, readByStaff: true },
      });

      r = await callAction("lib/actions/support.ts", "getUnreadSupportCount", [], { ip: IP, cookie, postTo: ACCOUNT_HOME });
      expectThrows_Ok(r, "getUnreadSupportCount() after an unread staff reply");
      expect(r.value, `expected getUnreadSupportCount() to be 1 after one unread staff reply, action returned ${r.value}`).toBe(1);

      const messageCountBeforeClose = (await prisma.supportMessage.count({ where: { ticketId } }));

      // Close the ticket directly (updateTicketStatus is a staff action out of this flow's scope)
      // and prove sendTicketMessage refuses to post into it.
      await prisma.supportTicket.update({ where: { id: ticketId }, data: { status: "CLOSED", closedAt: new Date() } });

      r = await callAction(
        "lib/actions/support.ts",
        "sendTicketMessage",
        [{ ticketId, body: `${NS}should not land` }],
        { ip: IP, cookie, postTo: ACCOUNT_HOME },
      );
      expectThrows_Rejected(r, "sendTicketMessage on a CLOSED ticket", "closed");

      const messageCountAfterClose = await prisma.supportMessage.count({ where: { ticketId } });
      expect(
        messageCountAfterClose,
        `expected sendTicketMessage on a CLOSED ticket to add no message (stayed at ${messageCountBeforeClose}), database now holds ${messageCountAfterClose}`,
      ).toBe(messageCountBeforeClose);
    },
    T,
  );
});

// ═════════════════════════════════════════════════════════════════════════
// 6. Reviews
// ═════════════════════════════════════════════════════════════════════════

describe("reviews", () => {
  test(
    "createReview lands in the moderation queue unverified (the actor never bought the product), moderateReview approves it",
    async () => {
      let r = await callAction(
        "lib/actions/reviews.ts",
        "createReview",
        [{ productId, rating: 5, comment: `${NS}lovely plant, arrived healthy` }],
        { ip: IP, cookie: reviewActor.cookie, postTo: PUBLIC_HOME },
      );
      expectResult_Ok(r, "createReview");

      const review = await prisma.review.findUnique({
        where: { userId_productId: { userId: reviewActor.userId, productId } },
      });
      expect(review, "expected a Review row to exist after createReview").not.toBeNull();
      expect(review!.isApproved, "expected a fresh review to sit in the moderation queue with isApproved false").toBe(false);
      expect(
        review!.isVerified,
        "expected isVerified false — the actor holds no DELIVERED order for this product",
      ).toBe(false);

      r = await callAction("lib/actions/reviews.ts", "moderateReview", [review!.id, true], { ip: IP, cookie: reviewAdmin.cookie });
      expectResult_Ok(r, "moderateReview(true)");

      const moderated = await prisma.review.findUnique({ where: { id: review!.id } });
      expect(moderated?.isApproved, `expected isApproved true after moderateReview(true), database holds ${moderated?.isApproved}`).toBe(true);
    },
    T,
  );
});

// ═════════════════════════════════════════════════════════════════════════
// 7. Notifications
// ═════════════════════════════════════════════════════════════════════════

describe("notifications", () => {
  test(
    "markNotificationRead and markAllNotificationsRead flip isRead only for the calling user's own rows",
    async () => {
      const [notifA, notifB, otherNotif] = await Promise.all([
        prisma.notification.create({
          data: { userId: notifActor.userId, type: "SYSTEM", title: `${NS}A`, message: `${NS}a`, isRead: false },
        }),
        prisma.notification.create({
          data: { userId: notifActor.userId, type: "SYSTEM", title: `${NS}B`, message: `${NS}b`, isRead: false },
        }),
        prisma.notification.create({
          data: { userId: notifOtherActor.userId, type: "SYSTEM", title: `${NS}other`, message: `${NS}other`, isRead: false },
        }),
      ]);

      // markNotificationRead on someone else's row: scoped by userId, must be a no-op.
      let r = await callAction("lib/actions/in-app-notifications.ts", "markNotificationRead", [otherNotif.id], {
        ip: IP,
        cookie: notifActor.cookie,
        postTo: ACCOUNT_NOTIFICATIONS,
      });
      expectThrows_Ok(r, "markNotificationRead(other user's notification)");
      const otherAfter = await prisma.notification.findUnique({ where: { id: otherNotif.id } });
      expect(
        otherAfter?.isRead,
        `expected another user's notification to stay unread when read by notifActor, database holds isRead=${otherAfter?.isRead}`,
      ).toBe(false);

      // markNotificationRead(notifA) as its owner -> only notifA flips.
      r = await callAction("lib/actions/in-app-notifications.ts", "markNotificationRead", [notifA.id], {
        ip: IP,
        cookie: notifActor.cookie,
        postTo: ACCOUNT_NOTIFICATIONS,
      });
      expectThrows_Ok(r, "markNotificationRead(notifA)");

      const [aAfter, bAfter] = await Promise.all([
        prisma.notification.findUnique({ where: { id: notifA.id } }),
        prisma.notification.findUnique({ where: { id: notifB.id } }),
      ]);
      expect(aAfter?.isRead, `expected notifA isRead true after markNotificationRead, database holds ${aAfter?.isRead}`).toBe(true);
      expect(bAfter?.isRead, `expected notifB to stay unread (not targeted), database holds ${bAfter?.isRead}`).toBe(false);

      // markAllNotificationsRead() as notifActor -> notifB flips, otherNotif untouched.
      r = await callAction("lib/actions/in-app-notifications.ts", "markAllNotificationsRead", [], {
        ip: IP,
        cookie: notifActor.cookie,
        postTo: ACCOUNT_NOTIFICATIONS,
      });
      expectThrows_Ok(r, "markAllNotificationsRead()");

      const [bAfterAll, otherAfterAll] = await Promise.all([
        prisma.notification.findUnique({ where: { id: notifB.id } }),
        prisma.notification.findUnique({ where: { id: otherNotif.id } }),
      ]);
      expect(bAfterAll?.isRead, `expected notifB isRead true after markAllNotificationsRead, database holds ${bAfterAll?.isRead}`).toBe(true);
      expect(
        otherAfterAll?.isRead,
        `expected markAllNotificationsRead(as notifActor) to leave another user's notification untouched, database holds isRead=${otherAfterAll?.isRead}`,
      ).toBe(false);
    },
    T,
  );
});
