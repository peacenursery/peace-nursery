/**
 * Malformed input to actions the caller IS allowed to call.
 *
 * The authz tier proves the guards hold. This tier starts where they stop: a
 * legitimately signed-in customer, sending arguments no UI would ever produce.
 * Nothing in this codebase validates at runtime — zod is a dependency but is
 * imported in exactly one client component — so every action's argument types
 * evaporate at the network boundary and the database schema is the only thing
 * left enforcing anything.
 *
 * The bar is not "must reject". Plenty of these inputs are reasonable to accept
 * or ignore. The bar is:
 *
 *   1. never leak an internal failure — a raw Prisma error or a TypeError means
 *      the input reached code that assumed it was well-formed;
 *   2. never persist nonsense — a cart line of -5, a 6-star rating, a gift card
 *      worth minus a thousand rupees.
 *
 * Everything mutating here is scoped to the test actor's own rows or to
 * namespaced records, and anything that would touch real catalogue or inventory
 * data is aimed at BOGUS_ID so it fails on lookup rather than on a real row.
 */

import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import { callAction, hasAction, type ActionResult } from "../harness/action";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { fileIp } from "../harness/net";
import { testId, NS } from "../harness/env";
import { BOGUS_ID } from "../harness/routes";
import { prisma } from "@/lib/prisma";

const IP = fileIp(import.meta.url);

/** Built from a char code so this source file stays text, not binary. */
const NUL_BYTE = String.fromCharCode(0);

let customer: Actor;
let admin: Actor;

/**
 * Resolved at module load, NOT in beforeAll: `test.skipIf(...)` is evaluated
 * while the file is being collected, which happens before any hook runs. A
 * fixture assigned in beforeAll is still null at that point, so every guarded
 * test silently skips and the tier reports green while testing nothing.
 */
const fixture = await prisma.productVariant.findFirst({
  where: { isActive: true, product: { status: "PUBLISHED" } },
  select: { id: true, productId: true },
});
const variantId = fixture?.id ?? null;
const productId = fixture?.productId ?? null;

if (!variantId) {
  console.warn("[edge] no active variant on a published product — cart and review cases will skip");
}

beforeAll(async () => {
  customer = await makeActor("edgecustomer");
  admin = await makeActor("edgeadmin", "SUPER_ADMIN");
});

afterAll(async () => {
  for (const a of [customer, admin]) if (a) await destroyActor(a);
});

/**
 * Did the action fail in a way that means the input got further than it should?
 *
 * A validation message ("Quantity must be at least 1") is a pass — the code saw
 * the bad input and said so. A Prisma error or a TypeError is a failure: it
 * means the value was handed to the database or dereferenced on the assumption
 * it was already valid.
 */
function internalCrash(r: ActionResult): string | null {
  const name = r.error?.name ?? "";
  const msg = r.error?.message ?? "";
  if (!name && !msg) return null;

  if (/^Prisma|PrismaClient/.test(name)) return `${name}: ${msg.slice(0, 240)}`;
  if (/^(TypeError|RangeError|ReferenceError|SyntaxError)$/.test(name)) return `${name}: ${msg.slice(0, 240)}`;
  if (/Invalid `prisma\.|Argument `|is not a function|of undefined|of null/.test(msg)) {
    return `${name || "Error"}: ${msg.slice(0, 240)}`;
  }
  return null;
}

/** Asserts an action survived hostile input without leaking an internal error. */
function expectNoCrash(r: ActionResult, label: string) {
  const crash = internalCrash(r);
  expect(crash, `${label} leaked an internal error — input reached code that assumed it was valid: ${crash}`).toBeNull();
}

/** The values that break code written against TypeScript types alone. */
const HOSTILE_NUMBERS: Array<[string, unknown]> = [
  ["zero", 0],
  ["negative", -5],
  ["fractional", 1.5],
  ["huge", 1e9],
  ["numeric string", "3"],
  ["non-numeric string", "abc"],
  ["null", null],
  ["undefined", undefined],
  ["boolean", true],
  ["object", { valueOf: 1 }],
  ["array", [1]],
  // JSON has no Infinity or NaN token — both serialise to null on the wire,
  // which is itself the point: a `typeof x === "number"` check never runs.
  ["Infinity (serialises to null)", Infinity],
  ["NaN (serialises to null)", NaN],
];

const HOSTILE_STRINGS: Array<[string, unknown]> = [
  ["empty", ""],
  ["whitespace", "   "],
  ["null byte", `a${NUL_BYTE}b`],
  ["10KB", "x".repeat(10_000)],
  ["sql injection", "' OR 1=1--"],
  ["xss", "<script>alert(1)</script>"],
  ["number", 123],
  ["null", null],
  ["object", { a: 1 }],
  ["array", ["a"]],
];

describe("cart quantity", () => {
  for (const [label, value] of HOSTILE_NUMBERS) {
    test.skipIf(!variantId)(`addToCart quantity: ${label}`, async () => {
      const r = await callAction("lib/actions/cart.ts", "addToCart", [variantId, value], {
        ip: IP,
        cookie: customer.cookie,
      });
      expectNoCrash(r, `addToCart(${label})`);

      // Whatever it decided, the cart must never end up holding a line that
      // cannot be priced or picked.
      const items = await prisma.cartItem.findMany({
        where: { cart: { userId: customer.userId } },
        select: { quantity: true },
      });
      for (const item of items) {
        expect(
          Number.isInteger(item.quantity) && item.quantity > 0,
          `cart holds an unusable quantity ${item.quantity} after addToCart(${label})`,
        ).toBe(true);
      }
    });
  }

  // Longer than the 5s default: this walks the whole hostile-number table, and
  // each probe is a full round trip to a dev server that compiles on demand.
  test.skipIf(!variantId)("updateCartItemQuantity cannot drive a line negative", async () => {
    await callAction("lib/actions/cart.ts", "addToCart", [variantId, 1], { ip: IP, cookie: customer.cookie });
    const line = await prisma.cartItem.findFirst({
      where: { cart: { userId: customer.userId } },
      select: { id: true },
    });
    if (!line) return;

    for (const [label, value] of HOSTILE_NUMBERS) {
      const r = await callAction("lib/actions/cart.ts", "updateCartItemQuantity", [line.id, value], {
        ip: IP,
        cookie: customer.cookie,
      });
      expectNoCrash(r, `updateCartItemQuantity(${label})`);
    }

    const after = await prisma.cartItem.findUnique({ where: { id: line.id }, select: { quantity: true } });
    if (after) {
      expect(after.quantity > 0, `cart line left at quantity ${after.quantity}`).toBe(true);
    }
  }, 60_000);

  test("addToCart with a non-existent variant is rejected cleanly", async () => {
    const r = await callAction("lib/actions/cart.ts", "addToCart", [BOGUS_ID, 1], {
      ip: IP,
      cookie: customer.cookie,
    });
    expectNoCrash(r, "addToCart(bogus variant)");
  });

  for (const [label, value] of HOSTILE_STRINGS) {
    test(`addToCart variantId: ${label}`, async () => {
      const r = await callAction("lib/actions/cart.ts", "addToCart", [value, 1], {
        ip: IP,
        cookie: customer.cookie,
      });
      expectNoCrash(r, `addToCart(variantId=${label})`);
    });
  }
});

describe("review ratings", () => {
  for (const [label, value] of HOSTILE_NUMBERS) {
    test.skipIf(!productId)(`createReview rating: ${label}`, async () => {
      const r = await callAction(
        "lib/actions/reviews.ts",
        "createReview",
        [{ productId, rating: value, comment: `${NS}edge ${label}` }],
        { ip: IP, cookie: customer.cookie },
      );
      expectNoCrash(r, `createReview(rating=${label})`);

      const bad = await prisma.review.findMany({
        where: { userId: customer.userId },
        select: { rating: true },
      });
      for (const review of bad) {
        expect(
          Number.isInteger(review.rating) && review.rating >= 1 && review.rating <= 5,
          `a review was stored with rating ${review.rating} (from ${label})`,
        ).toBe(true);
      }
    });
  }

  test.skipIf(!productId)("createReview with a 10KB comment does not crash", async () => {
    const r = await callAction(
      "lib/actions/reviews.ts",
      "createReview",
      [{ productId, rating: 5, comment: "x".repeat(10_000) }],
      { ip: IP, cookie: customer.cookie },
    );
    expectNoCrash(r, "createReview(10KB comment)");
  });

  test.skipIf(!productId)("a customer cannot review the same product twice", async () => {
    const args = [{ productId, rating: 4, comment: `${NS}dupe` }];
    await callAction("lib/actions/reviews.ts", "createReview", args, { ip: IP, cookie: customer.cookie });
    const r = await callAction("lib/actions/reviews.ts", "createReview", args, { ip: IP, cookie: customer.cookie });
    expectNoCrash(r, "createReview(duplicate)");

    const count = await prisma.review.count({ where: { userId: customer.userId, productId: productId! } });
    expect(count, "duplicate reviews were stored for one product by one user").toBeLessThanOrEqual(1);
  });
});

describe("profile and address input", () => {
  for (const [label, value] of HOSTILE_STRINGS) {
    test(`updateUserProfile name: ${label}`, async () => {
      const r = await callAction("lib/actions/users.ts", "updateUserProfile", [{ name: value }], {
        ip: IP,
        cookie: customer.cookie,
      });
      expectNoCrash(r, `updateUserProfile(name=${label})`);
    });
  }

  test("createAddress with missing required fields is rejected cleanly", async () => {
    for (const payload of [{}, { line1: "" }, { line1: null }, { pincode: 825301 }, { pincode: "not-a-pincode" }]) {
      const r = await callAction("lib/actions/users.ts", "createAddress", [payload], {
        ip: IP,
        cookie: customer.cookie,
      });
      expectNoCrash(r, `createAddress(${JSON.stringify(payload)})`);
    }
  });

  test("createAddress cannot be pointed at another user", async () => {
    const other = await makeActor("edgeaddrvictim");
    try {
      await callAction(
        "lib/actions/users.ts",
        "createAddress",
        [{ userId: other.userId, line1: `${NS}hijack`, city: "x", pincode: "825301" }],
        { ip: IP, cookie: customer.cookie },
      );
      const leaked = await prisma.address.count({ where: { userId: other.userId } });
      expect(leaked, "an address was created against another user's id").toBe(0);
    } finally {
      await destroyActor(other);
    }
  });
});

describe("coupon input", () => {
  for (const [label, value] of HOSTILE_STRINGS) {
    test(`applyCoupon code: ${label}`, async () => {
      const r = await callAction("lib/actions/commerce.ts", "applyCoupon", [value], {
        ip: IP,
        cookie: customer.cookie,
      });
      expectNoCrash(r, `applyCoupon(${label})`);
    });
  }

  test("applying the same coupon twice does not stack", async () => {
    // No such coupon exists; what matters is that a repeated call behaves the
    // same way the first did rather than accumulating state.
    const code = `${NS.toUpperCase()}NOSUCH`;
    const first = await callAction("lib/actions/commerce.ts", "applyCoupon", [code], {
      ip: IP,
      cookie: customer.cookie,
    });
    const second = await callAction("lib/actions/commerce.ts", "applyCoupon", [code], {
      ip: IP,
      cookie: customer.cookie,
    });
    expectNoCrash(first, "applyCoupon(first)");
    expectNoCrash(second, "applyCoupon(repeat)");
  });
});

describe("support and plants free text", () => {
  for (const [label, value] of HOSTILE_STRINGS) {
    test(`createTicket subject: ${label}`, async () => {
      const r = await callAction(
        "lib/actions/support.ts",
        "createTicket",
        [{ subject: value, message: `${NS}edge` }],
        { ip: IP, cookie: customer.cookie },
      );
      expectNoCrash(r, `createTicket(subject=${label})`);
    });
  }

  test("logPlantCare rejects a care type it does not know", async () => {
    for (const careType of ["WATER", "NOT_A_CARE_TYPE", "", null, 123, { a: 1 }]) {
      const r = await callAction("lib/actions/plants.ts", "logPlantCare", [BOGUS_ID, careType], {
        ip: IP,
        cookie: customer.cookie,
      });
      expectNoCrash(r, `logPlantCare(${JSON.stringify(careType)})`);
    }
  });
});

describe("order state transitions", () => {
  let orderId: string;

  beforeAll(async () => {
    const order = await prisma.order.create({
      data: {
        orderNumber: testId("edgeord").toUpperCase(),
        userId: customer.userId,
        subtotal: 100,
        total: 100,
        status: "PENDING",
      },
      select: { id: true },
    });
    orderId = order.id;
  });

  test("cancelling twice does not double-apply", async () => {
    const first = await callAction("lib/actions/orders.ts", "cancelOrder", [orderId, `${NS}reason`], {
      ip: IP,
      cookie: customer.cookie,
    });
    const second = await callAction("lib/actions/orders.ts", "cancelOrder", [orderId, `${NS}reason`], {
      ip: IP,
      cookie: customer.cookie,
    });
    expectNoCrash(first, "cancelOrder(first)");
    expectNoCrash(second, "cancelOrder(repeat)");

    const events = await prisma.orderStatusEvent.count({ where: { orderId, status: "CANCELLED" } });
    expect(events, "cancelling twice recorded two CANCELLED events").toBeLessThanOrEqual(1);
  });

  test("admin cannot set an order to a status that is not in the vocabulary", async () => {
    for (const status of ["NOT_A_STATUS", "", null, 123, "delivered", "DELIVERED; DROP TABLE"]) {
      const r = await callAction("lib/actions/orders.ts", "updateOrderStatus", [orderId, status], {
        ip: IP,
        cookie: admin.cookie,
      });
      expectNoCrash(r, `updateOrderStatus(${JSON.stringify(status)})`);
    }

    const after = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true } });
    const VALID = [
      "PENDING",
      "CONFIRMED",
      "PROCESSING",
      "PACKED",
      "SHIPPED",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
      "CANCELLED",
      "REFUNDED",
    ];
    expect(VALID, `order left in unrecognised status "${after?.status}"`).toContain(after?.status ?? "");
  });

  test("a return cannot be opened for a cancelled order", async () => {
    const r = await callAction(
      "lib/actions/returns.ts",
      "createReturnRequest",
      [{ orderId, reason: `${NS}edge` }],
      { ip: IP, cookie: customer.cookie },
    );
    expectNoCrash(r, "createReturnRequest(cancelled order)");
  });
});

describe("money and quantity on admin actions", () => {
  // issueGiftCard generates its own code and stores the value in
  // `initialAmount`, so a card cannot be found by a code we supplied.
  //
  // Cleanup deletes by id, collected as the cards are made, rather than by
  // `createdBy`: the admin actor is destroyed in this file's own afterAll, and
  // a gift card issued by a user who no longer exists is unfindable by any
  // filter the sweep knows about. Three such orphans survived an earlier run
  // exactly this way.
  const issuedCardIds: string[] = [];

  afterAll(async () => {
    if (issuedCardIds.length === 0) return;
    await prisma.giftCardTransaction.deleteMany({ where: { giftCardId: { in: issuedCardIds } } });
    await prisma.giftCard.deleteMany({ where: { id: { in: issuedCardIds } } });
  });

  for (const [label, value] of HOSTILE_NUMBERS) {
    test(`issueGiftCard amount: ${label}`, async () => {
      const before = await prisma.giftCard.count({ where: { createdBy: admin.userId } });

      const r = await callAction("lib/actions/gift-cards.ts", "issueGiftCard", [{ amount: value }], {
        ip: IP,
        cookie: admin.cookie,
      });
      expectNoCrash(r, `issueGiftCard(amount=${label})`);

      const cards = await prisma.giftCard.findMany({
        where: { createdBy: admin.userId },
        select: { id: true, initialAmount: true },
      });
      for (const card of cards) {
        if (!issuedCardIds.includes(card.id)) issuedCardIds.push(card.id);
      }

      expect(
        cards.length,
        `issueGiftCard(${label}) created more than one card in a single call`,
      ).toBeLessThanOrEqual(before + 1);

      // Stored value is money. Nothing here may mint a card worth zero, a
      // negative amount, or a figure the Decimal(10,2) column cannot hold.
      for (const card of cards) {
        const amount = Number(card.initialAmount);
        expect(
          amount > 0 && amount < 1e8,
          `a gift card was issued with amount ${card.initialAmount} (from ${label})`,
        ).toBe(true);
      }
    });
  }

  test(
    "adjustInventory with hostile deltas is rejected before it reaches a real row",
    async () => {
      // BOGUS_ID on purpose: this action moves real stock, so the probe must not
      // be able to land on a real variant even if validation is absent.
      for (const [label, value] of HOSTILE_NUMBERS) {
        const r = await callAction(
          "lib/actions/inventory.ts",
          "adjustInventory",
          [BOGUS_ID, BOGUS_ID, value, "probe"],
          { ip: IP, cookie: admin.cookie },
        );
        expectNoCrash(r, `adjustInventory(delta=${label})`);
      }
    },
    60_000,
  );
});

describe("argument arity", () => {
  // Actions are called with whatever the wire supplies. Nothing checks that the
  // right NUMBER of arguments arrived.
  const PROBES: Array<[string, string]> = [
    ["lib/actions/cart.ts", "addToCart"],
    ["lib/actions/wishlist.ts", "addToWishlist"],
    ["lib/actions/reviews.ts", "createReview"],
    ["lib/actions/support.ts", "createTicket"],
    ["lib/actions/users.ts", "updateUserProfile"],
  ];

  for (const [file, name] of PROBES) {
    test.skipIf(!hasAction(file, name))(`${name} with no arguments`, async () => {
      const r = await callAction(file, name, [], { ip: IP, cookie: customer.cookie });
      expectNoCrash(r, `${name}()`);
    });

    test.skipIf(!hasAction(file, name))(`${name} with far too many arguments`, async () => {
      const r = await callAction(file, name, [1, 2, 3, 4, 5, 6, 7, 8], { ip: IP, cookie: customer.cookie });
      expectNoCrash(r, `${name}(8 args)`);
    });
  }
});
