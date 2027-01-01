/**
 * Every guarded server action, against every actor that must not reach it.
 *
 * Server actions are public POST endpoints. The only thing standing between an
 * anonymous request and `adjustInventory` is the guard at the top of the action
 * body — there is no framework-level gate, and proxy.ts only matches page
 * routes, not action POSTs. This tier fires each guarded action at an anonymous
 * caller and at a signed-in customer, and asserts it is refused.
 *
 * Safety: every destructive action is called with BOGUS_ID. If a guard is
 * missing, the action fails looking the row up instead of deleting a real one —
 * and that different failure shape is exactly what the assertion catches.
 * Creates use namespaced values, so anything that does slip through is swept.
 *
 * Argument shapes are deliberately minimal. A guard runs before it touches its
 * arguments, so `{}` is enough to prove it fires. An action that throws a
 * TypeError or a Prisma error instead of "Unauthorized" has used its input
 * BEFORE checking who is calling — which is itself the finding.
 */

import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import {
  callAction,
  hasAction,
  isUnauthorized,
  publicWorkerFor,
  type ActionResult,
} from "../harness/action";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { fileIp } from "../harness/net";
import { testId, NS } from "../harness/env";
import { BOGUS_ID } from "../harness/routes";
import { prisma } from "@/lib/prisma";

const IP = fileIp(import.meta.url);

let customer: Actor;
let victim: Actor;
let admin: Actor;

beforeAll(async () => {
  customer = await makeActor("authzcustomer");
  victim = await makeActor("authzvictim");
  admin = await makeActor("authzadmin", "SUPER_ADMIN");
});

afterAll(async () => {
  for (const a of [customer, victim, admin]) if (a) await destroyActor(a);
});

/** Minimal placeholder args, safe to send unauthenticated. */
const ID = [BOGUS_ID];
const NONE: unknown[] = [];
const EMPTY = [{}];

/**
 * Actions requiring staff. `[module, export, args]`.
 * Anonymous AND a signed-in customer must both be refused.
 */
const ADMIN_GUARDED: Array<[string, string, unknown[]]> = [
  ["lib/actions/analytics.ts", "getOrderAnalytics", NONE],
  ["lib/actions/analytics.ts", "getCouponAnalytics", NONE],
  ["lib/actions/analytics.ts", "getRevenueByDay", NONE],
  ["lib/actions/analytics.ts", "getSearchAnalytics", NONE],
  ["lib/actions/analytics.ts", "getFunnel", NONE],
  // getTrendingSearches is deliberately NOT here — see the block at the end.

  ["lib/actions/audit.ts", "getAuditLogs", EMPTY],
  ["lib/actions/audit.ts", "createAuditLog", [{ action: `${NS}probe`, resource: "test" }]],

  ["lib/actions/dashboard.ts", "getDashboardStats", NONE],
  ["lib/actions/dashboard.ts", "getRevenueByDay", NONE],

  ["lib/actions/categories.ts", "createCategory", [{ name: testId("cat"), slug: testId("cat") }]],
  ["lib/actions/categories.ts", "updateCategory", [BOGUS_ID, { name: testId("cat") }]],
  ["lib/actions/categories.ts", "deleteCategory", ID],

  ["lib/actions/collections.ts", "createCollection", [{ name: testId("col"), slug: testId("col") }]],
  ["lib/actions/collections.ts", "updateCollection", [BOGUS_ID, { name: testId("col") }]],

  ["lib/actions/content.ts", "getAllContentBlocks", NONE],
  ["lib/actions/content.ts", "createContentBlock", [{ key: testId("blk"), content: {} }]],
  ["lib/actions/content.ts", "updateContentBlock", [BOGUS_ID, {}]],
  ["lib/actions/content.ts", "deleteContentBlock", ID],
  ["lib/actions/content.ts", "toggleContentBlock", [BOGUS_ID, true]],

  ["lib/actions/products.ts", "createProduct", [{ name: testId("prod"), slug: testId("prod") }]],
  ["lib/actions/products.ts", "updateProduct", [BOGUS_ID, { name: testId("prod") }]],
  ["lib/actions/products.ts", "deleteProduct", ID],
  ["lib/actions/products.ts", "createVariant", [BOGUS_ID, { name: "x", sku: testId("sku"), price: 1 }]],
  ["lib/actions/products.ts", "setSelling", [BOGUS_ID, { channel: "BOTH", sizes: [] }]],
  ["lib/actions/products.ts", "addProductMedia", [BOGUS_ID, { url: "https://example.invalid/x.png" }]],
  ["lib/actions/products.ts", "deleteProductMedia", ID],
  ["lib/actions/products.ts", "setPrimaryProductMedia", [BOGUS_ID, BOGUS_ID]],

  ["lib/actions/inventory.ts", "getInventory", EMPTY],
  ["lib/actions/inventory.ts", "adjustInventory", [BOGUS_ID, BOGUS_ID, 1, "probe"]],
  ["lib/actions/inventory.ts", "getOutlets", NONE],
  ["lib/actions/inventory.ts", "createOutlet", [{ name: testId("outlet") }]],
  ["lib/actions/inventory.ts", "updateOutlet", [BOGUS_ID, {}]],
  ["lib/actions/inventory.ts", "createServiceArea", [BOGUS_ID, { name: testId("area") }]],
  ["lib/actions/inventory.ts", "updateServiceArea", [BOGUS_ID, {}]],
  ["lib/actions/inventory.ts", "saveAreaCoverage", [BOGUS_ID, []]],

  ["lib/actions/approvals.ts", "reviewOutletProduct", [BOGUS_ID, { approve: true }]],
  ["lib/actions/approvals.ts", "reviewListing", [BOGUS_ID, { approve: true }]],
  ["lib/actions/approvals.ts", "reviewChangeRequest", [BOGUS_ID, { approve: true }]],

  ["lib/actions/markets.ts", "getMarkets", NONE],
  ["lib/actions/markets.ts", "saveMarket", [null, { name: testId("market") }]],
  ["lib/actions/markets.ts", "getProductMarketPrices", ID],
  ["lib/actions/markets.ts", "setMarketPrice", [BOGUS_ID, BOGUS_ID, 1]],

  ["lib/actions/orders.ts", "getOrders", EMPTY],
  ["lib/actions/orders.ts", "getOrderCount", NONE],
  ["lib/actions/orders.ts", "getOrderById", ID],
  ["lib/actions/orders.ts", "updateOrderStatus", [BOGUS_ID, "DELIVERED"]],

  ["lib/actions/users.ts", "getUsers", EMPTY],
  ["lib/actions/users.ts", "getUserById", ID],
  ["lib/actions/users.ts", "getCustomerCount", NONE],

  ["lib/actions/returns.ts", "getReturnRequests", EMPTY],
  ["lib/actions/returns.ts", "resolveComplaint", [{ id: BOGUS_ID, resolution: "REJECT", outletAtFault: false, notes: "probe" }]],

  ["lib/actions/reviews.ts", "getPendingReviews", NONE],
  ["lib/actions/reviews.ts", "moderateReview", [BOGUS_ID, "APPROVED"]],

  ["lib/actions/gift-cards.ts", "getGiftCards", EMPTY],
  ["lib/actions/gift-cards.ts", "issueGiftCard", [{ amount: 1, code: `${NS.toUpperCase()}${Date.now()}` }]],
  ["lib/actions/gift-cards.ts", "setGiftCardStatus", [BOGUS_ID, "DISABLED"]],

  ["lib/actions/rules.ts", "getRules", EMPTY],
  ["lib/actions/rules.ts", "getRuleById", ID],
  ["lib/actions/rules.ts", "getRuleFormOptions", NONE],
  ["lib/actions/rules.ts", "getRuleStats", ID],
  ["lib/actions/rules.ts", "createRule", [{ name: testId("rule") }]],
  ["lib/actions/rules.ts", "updateRule", [BOGUS_ID, {}]],
  ["lib/actions/rules.ts", "publishRule", ID],
  ["lib/actions/rules.ts", "pauseRule", ID],
  ["lib/actions/rules.ts", "archiveRule", ID],
  ["lib/actions/rules.ts", "duplicateRule", ID],
  ["lib/actions/rules.ts", "simulateCheckout", EMPTY],
  ["lib/actions/rules.ts", "getRuleApprovalState", ID],
  ["lib/actions/rules.ts", "requestRuleApproval", ID],
  ["lib/actions/rules.ts", "decideRuleApproval", [BOGUS_ID, "APPROVED"]],

  ["lib/actions/support.ts", "getSupportQueue", EMPTY],
  ["lib/actions/support.ts", "getAssignableStaff", NONE],
  ["lib/actions/support.ts", "updateTicketStatus", [BOGUS_ID, "CLOSED"]],
  ["lib/actions/support.ts", "assignTicket", [BOGUS_ID, BOGUS_ID]],

  ["lib/actions/search-discovery.ts", "getSearchDiscoveryConfig", NONE],
  ["lib/actions/search-discovery.ts", "saveSearchDiscovery", EMPTY],

  ["lib/actions/team.ts", "grantRole", [{ person: "pntest-nobody@pntest.invalid", role: "SUPER_ADMIN" }]],
  ["lib/actions/team.ts", "removeRole", ID],
  ["lib/actions/finance.ts", "setCategoryCommission", [{ categoryId: BOGUS_ID, percent: 5 }]],
  ["lib/actions/finance.ts", "adjustOutletBalance", [{ outletId: BOGUS_ID, amount: 100, note: "x" }]],
  ["lib/actions/finance.ts", "payWithdrawal", [{ requestId: BOGUS_ID, method: "CASH", reference: "x" }]],
  ["lib/actions/finance.ts", "agreeWithdrawal", [BOGUS_ID]],
  ["lib/actions/finance.ts", "declineWithdrawal", [{ requestId: BOGUS_ID, reason: "x" }]],
];

/** Actions that need a signed-in customer. Anonymous must not get data back. */
const SESSION_REQUIRED: Array<[string, string, unknown[]]> = [
  // Outlet panel: anonymous refused here; a signed-in non-member and a member
  // of another outlet are refused in 45-outlet.test.ts.
  ["lib/actions/outlet.ts", "applyForOutlet", EMPTY],
  ["lib/actions/outlet.ts", "updateOutletProfile", ["pntest-nope", {}]],
  ["lib/actions/outlet-wallet.ts", "requestOutletWithdrawal", ["pntest-nope", { amount: 100, payoutDetails: "x" }]],
  ["lib/actions/outlet-wallet.ts", "cancelOutletWithdrawal", ["pntest-nope", BOGUS_ID]],
  ["lib/actions/outlet.ts", "setProductCod", ["pntest-nope", BOGUS_ID, false]],
  ["lib/actions/outlet.ts", "createOutletProduct", ["pntest-nope", {}]],
  ["lib/actions/outlet.ts", "updateOutletProduct", ["pntest-nope", BOGUS_ID, {}]],
  ["lib/actions/outlet.ts", "setOutletSelling", ["pntest-nope", BOGUS_ID, {}]],
  ["lib/actions/outlet.ts", "addOutletVariant", ["pntest-nope", BOGUS_ID, {}]],
  ["lib/actions/outlet.ts", "createOutletCategory", ["pntest-nope", "x"]],
  ["lib/actions/outlet.ts", "saveListing", ["pntest-nope", {}]],
  ["lib/actions/outlet.ts", "setOutletStock", ["pntest-nope", BOGUS_ID, 1]],
  ["lib/actions/outlet.ts", "confirmAllStock", ["pntest-nope"]],
  ["lib/actions/outlet.ts", "requestAreaChange", ["pntest-nope", null, {}]],
  ["lib/actions/outlet.ts", "setDeliveryFees", ["pntest-nope", {}]],
  ["lib/actions/outlet.ts", "inviteTeamMember", ["pntest-nope", "+916000000000", "OUTLET_STAFF"]],
  ["lib/actions/outlet.ts", "revokeInvite", ["pntest-nope", BOGUS_ID]],
  ["lib/actions/outlet.ts", "acceptOutletInvite", ID],
  ["lib/actions/outlet.ts", "declineOutletInvite", ID],
  ["lib/actions/outlet.ts", "removeTeamMember", ["pntest-nope", BOGUS_ID]],

  ["lib/actions/outlet-orders.ts", "handOverOutletPickup", ["pntest-nope", BOGUS_ID, "0000"]],
  ["lib/actions/outlet-orders.ts", "refundOutletPickup", ["pntest-nope", BOGUS_ID, "nope"]],
  ["lib/actions/in-shop.ts", "payForPickup", ["pntest-nope", 1]],

  ["lib/actions/cart.ts", "getCart", NONE],
  ["lib/actions/cart.ts", "getCartItemCount", NONE],
  ["lib/actions/cart.ts", "addToCart", [BOGUS_ID, 1]],
  ["lib/actions/cart.ts", "updateCartItemQuantity", [BOGUS_ID, 2]],
  ["lib/actions/cart.ts", "removeFromCart", ID],
  ["lib/actions/cart.ts", "clearCart", NONE],
  ["lib/actions/cart.ts", "mergeGuestCart", [`${BOGUS_ID}:1`]],

  ["lib/actions/commerce.ts", "calculateCartTotal", NONE],
  ["lib/actions/commerce.ts", "getEligibleCouponsForCart", NONE],
  ["lib/actions/commerce.ts", "applyCoupon", [`${NS.toUpperCase()}NOPE`]],
  ["lib/actions/commerce.ts", "removeCoupon", NONE],

  ["lib/actions/wishlist.ts", "getWishlist", NONE],
  ["lib/actions/wishlist.ts", "getWishlistCount", NONE],
  ["lib/actions/wishlist.ts", "addToWishlist", ID],
  ["lib/actions/wishlist.ts", "removeFromWishlist", ID],
  ["lib/actions/wishlist.ts", "isInWishlist", ID],

  ["lib/actions/loyalty.ts", "getMyPointsSummary", NONE],
  ["lib/actions/loyalty.ts", "getMyPointsHistory", NONE],

  ["lib/actions/plants.ts", "getMyPlants", NONE],
  ["lib/actions/plants.ts", "getMyPlant", ID],
  ["lib/actions/plants.ts", "getPlantsDueCount", NONE],
  ["lib/actions/plants.ts", "getAddablePurchasedPlants", NONE],
  ["lib/actions/plants.ts", "addPlant", [{ nickname: testId("plant") }]],
  ["lib/actions/plants.ts", "updatePlant", [BOGUS_ID, {}]],
  ["lib/actions/plants.ts", "logPlantCare", [BOGUS_ID, "WATER"]],
  ["lib/actions/plants.ts", "archivePlant", ID],

  ["lib/actions/orders.ts", "getUserOrders", NONE],
  ["lib/actions/orders.ts", "getOrderByIdForCustomer", ID],
  ["lib/actions/orders.ts", "cancelOrder", [BOGUS_ID, "probe"]],
  ["lib/actions/orders.ts", "cancelMyDelivery", [BOGUS_ID, BOGUS_ID, "probe"]],

  ["lib/actions/payments.ts", "initiatePayment", ID],
  ["lib/actions/payments.ts", "verifyPayment", [{ orderId: BOGUS_ID }]],

  ["lib/actions/returns.ts", "createReturnRequest", [{ orderId: BOGUS_ID, reason: "probe" }]],
  ["lib/actions/returns.ts", "getUserReturnRequests", NONE],

  ["lib/actions/reviews.ts", "createReview", [{ productId: BOGUS_ID, rating: 5, comment: "probe" }]],
  ["lib/actions/reviews.ts", "getUserReviews", NONE],

  ["lib/actions/support.ts", "createTicket", [{ subject: testId("tkt"), message: "probe" }]],
  ["lib/actions/support.ts", "getMyTickets", NONE],
  ["lib/actions/support.ts", "getTicket", ID],
  ["lib/actions/support.ts", "sendTicketMessage", [BOGUS_ID, "probe"]],
  ["lib/actions/support.ts", "getUnreadSupportCount", NONE],
  ["lib/actions/support.ts", "getMyOrdersToAskAbout", NONE],
  ["lib/actions/support.ts", "markMyTicketSorted", ID],
  ["lib/actions/support.ts", "createRiderTicket", [{ subject: "x", message: "probe" }]],

  ["lib/actions/users.ts", "getCurrentUser", NONE],
  ["lib/actions/users.ts", "updateUserProfile", [{ name: testId("name") }]],
  ["lib/actions/users.ts", "createAddress", [{ line1: "probe", city: "probe", pincode: "825301" }]],
  ["lib/actions/users.ts", "updateAddress", [BOGUS_ID, {}]],
  ["lib/actions/users.ts", "deleteAddress", ID],

  ["lib/actions/notifications.ts", "getNotificationPreferences", NONE],
  ["lib/actions/notifications.ts", "updateNotificationPreferences", EMPTY],

  ["lib/actions/in-app-notifications.ts", "getNotifications", NONE],
  ["lib/actions/in-app-notifications.ts", "getUnreadNotificationCount", NONE],
  ["lib/actions/in-app-notifications.ts", "markNotificationRead", ID],
  ["lib/actions/in-app-notifications.ts", "markAllNotificationsRead", NONE],

  [
    "lib/actions/push.ts",
    "registerPushSubscription",
    [{ endpoint: "https://push.example/probe", keys: { p256dh: "x".repeat(40), auth: "x".repeat(16) } }],
  ],
  ["lib/actions/push.ts", "unregisterPushSubscription", ["https://push.example/probe"]],
  ["lib/actions/push.ts", "hasPushSubscription", NONE],

  ["lib/actions/media.ts", "getSignedMediaUrls", [[BOGUS_ID]]],
];

function describeResult(r: ActionResult): string {
  if (r.error) return `${r.status} ${r.error.name ?? "Error"}: ${r.error.message ?? ""}`.slice(0, 300);
  return `${r.status} returned ${JSON.stringify(r.value)?.slice(0, 200)}`;
}

describe("admin-guarded actions reject anonymous callers", () => {
  for (const [file, name, args] of ADMIN_GUARDED) {
    test.skipIf(!hasAction(file, name))(`anon ${file}#${name}`, async () => {
      const r = await callAction(file, name, args, { ip: IP });
      expect(isUnauthorized(r), `expected a guard rejection, got ${describeResult(r)}`).toBe(true);
    });
  }
});

describe("admin-guarded actions reject signed-in customers", () => {
  for (const [file, name, args] of ADMIN_GUARDED) {
    test.skipIf(!hasAction(file, name))(`customer ${file}#${name}`, async () => {
      const r = await callAction(file, name, args, { ip: IP, cookie: customer.cookie });
      expect(isUnauthorized(r), `expected a guard rejection, got ${describeResult(r)}`).toBe(true);
    });
  }
});

describe("session-required actions reject anonymous callers", () => {
  for (const [file, name, args] of SESSION_REQUIRED) {
    test.skipIf(!hasAction(file, name))(`anon ${file}#${name}`, async () => {
      const r = await callAction(file, name, args, { ip: IP });

      // Some of these return null/[] for a signed-out caller rather than
      // throwing, which is a legitimate design. What is never acceptable is
      // returning populated data, or mutating and reporting success.
      if (r.error) return;
      const v = r.value;
      const empty =
        v === null ||
        v === undefined ||
        v === 0 ||
        v === false ||
        (Array.isArray(v) && v.length === 0) ||
        // An empty object carries no data either — getSignedMediaUrls returns
        // {} for a caller with no session, which is a refusal, not a leak.
        (v !== null && typeof v === "object" && Object.keys(v as object).length === 0) ||
        (typeof v === "object" && (v as { success?: boolean }).success === false);

      expect(empty, `anonymous call succeeded with data: ${describeResult(r)}`).toBe(true);
    });
  }
});

/**
 * lib/actions/wishlist-alerts.ts carries no guard — documented as an internal
 * helper only reached from products.ts/inventory.ts writes. But "use server"
 * makes it a public POST endpoint regardless of who the author expected to call
 * it, and it fans out notifications. If an anonymous caller can drive it, that
 * is a spam vector.
 */
describe("internal fan-out helpers are not publicly drivable", () => {
  /**
   * These were "use server" exports with no guard, so they were public POST
   * endpoints. Next bundles an action into every page that transitively
   * imports it, and products.ts pulled notifyPriceDrop into the homepage
   * bundle — so an anonymous caller could fan out an in-app notification, with
   * the title, message and link it chose, to every customer holding that
   * product on a wishlist.
   *
   * Worse, the audience query is `where: { productId }`, and Prisma treats an
   * `undefined` filter as no filter at all. A malformed argument therefore
   * addressed every wishlist row in the database rather than none.
   *
   * The fix was to stop them being endpoints: the module is now `server-only`
   * rather than `use server`, since both callers are already-guarded server
   * actions. So the strongest assertion available is that they are no longer
   * in the action manifest at all — an endpoint that does not exist cannot be
   * called by anyone.
   */
  for (const name of ["notifyPriceDrop", "notifyBackInStock"]) {
    // Asserted by ACTUALLY CALLING it, not by reading the manifest.
    //
    // The dev manifest is written incrementally and keeps entries for actions
    // that have since stopped being actions, so "is it listed?" and even "which
    // pages list it?" are both unreliable — after this fix the manifest still
    // named /services/diagnosis as a worker while a POST there did nothing.
    // Execution is the only thing that cannot go stale.
    //
    // Probed from several public pages rather than one, so a stale entry
    // pointing at some other page is covered too.
    test(`wishlist-alerts#${name} does not execute for an anonymous caller`, async () => {
      if (!hasAction("lib/actions/wishlist-alerts.ts", name)) return; // gone entirely — nothing to probe

      for (const postTo of ["/", "/shop", "/services/diagnosis"]) {
        let ran: boolean;
        try {
          const r = await callAction(
            "lib/actions/wishlist-alerts.ts",
            name,
            [{ productId: BOGUS_ID, productSlug: "x", productName: "x", oldPricePaise: 200, newPricePaise: 100 }],
            { ip: IP, postTo },
          );
          // The fan-out returns the size of the audience it notified. A number
          // means it ran; anything else means the request never reached it.
          ran = typeof r.value === "number";
        } catch (err) {
          // callAction throws on `x-nextjs-action-not-found`, which here is the
          // strongest possible pass: the running server does not recognise the
          // id at all, so the export is no longer an endpoint.
          if (!/not found|rejected as unknown/i.test((err as Error).message)) throw err;
          ran = false;
        }

        expect(ran, `anonymous caller drove the notification fan-out via ${postTo}`).toBe(false);
      }
    }, 60_000);
  }
});

/**
 * Does the guard protect the ACTION, or only the URL?
 *
 * By default callAction POSTs to a page that bundles the action, which for
 * staff actions is a page under /admin — where proxy.ts issues a 307 before the
 * action runs. That is a real defence, but it defends the route. An attacker
 * picks the URL, so the question that matters is whether the same action id,
 * POSTed to a PUBLIC url that proxy.ts does not match, still executes.
 *
 * If it 307s or 404s here, the action was never reachable from "/" and the
 * defence holds. If it runs, only the in-action guard stands between an
 * anonymous request and the mutation — which is precisely why those guards must
 * never be omitted.
 */
describe("admin actions POSTed to a public URL", () => {
  // POSTing to a page that does not bundle the action is a silent no-op (200,
  // no result row) — it proves nothing. Each probe must go to a page that
  // genuinely carries the action, which publicWorkerFor() finds from the
  // manifest's own import graph.
  for (const [file, name, args] of ADMIN_GUARDED) {
    const url = hasAction(file, name) ? publicWorkerFor(file, name) : null;

    test.skipIf(!url)(`anon POST ${url ?? "(no public worker)"} -> ${file}#${name}`, async () => {
      const r = await callAction(file, name, args, { ip: IP, postTo: url! });
      expect(
        isUnauthorized(r),
        `admin action reachable and unguarded from public URL ${url}: ${describeResult(r)}`,
      ).toBe(true);
    });
  }

  test("report which admin actions are reachable from public URLs at all", () => {
    const exposed = ADMIN_GUARDED.filter(([f, n]) => hasAction(f, n) && publicWorkerFor(f, n)).map(
      ([f, n]) => `${n} via ${publicWorkerFor(f, n)}`,
    );
    console.log(
      `[authz] ${exposed.length}/${ADMIN_GUARDED.length} admin actions are bundled into a public page ` +
        `(proxy.ts does not gate these; only the in-action guard does):\n  ${exposed.join("\n  ")}`,
    );
    expect(exposed.length).toBeGreaterThanOrEqual(0); // informational
  });
});

/**
 * Unguarded on purpose, and correct — but worth pinning down.
 *
 * getTrendingSearches sits in lib/actions/analytics.ts among six exports that
 * all call requirePermission("analytics","read"), and is the only one without a
 * guard. That is deliberate: app/(customer)/search/page.tsx renders it for
 * anonymous visitors. The risk is not the current behaviour, it is that the
 * file reads as "the analytics module, all staff-only" at a glance, so the next
 * person to add an export here may follow the wrong neighbour.
 *
 * What must stay true is the shape of what it returns: aggregate query strings
 * that several different people searched, never raw rows and never anything
 * identifying who searched.
 */
describe("intentionally public analytics", () => {
  test("getTrendingSearches returns only aggregate strings to an anonymous caller", async () => {
    // Must POST to the public page that bundles it: the default worker is
    // /admin/analytics, where proxy.ts 307s before the action ever runs.
    const url = publicWorkerFor("lib/actions/analytics.ts", "getTrendingSearches");
    expect(url, "getTrendingSearches has no public worker — has /search stopped importing it?").not.toBeNull();

    const r = await callAction("lib/actions/analytics.ts", "getTrendingSearches", NONE, { ip: IP, postTo: url! });
    expect(r.error, `unexpected failure: ${describeResult(r)}`).toBeNull();

    const value = r.value;
    expect(Array.isArray(value), `expected an array of strings, got ${JSON.stringify(value)?.slice(0, 200)}`).toBe(true);

    for (const entry of value as unknown[]) {
      // A string, never an object: an object would mean row data (and with it
      // counts, timestamps, or a userId) reaching the public.
      expect(typeof entry, `trending entry is not a plain string: ${JSON.stringify(entry)}`).toBe("string");
      expect((entry as string).length).toBeLessThanOrEqual(40);
    }
  });
});

describe("cross-user access (IDOR)", () => {
  let victimOrderId: string | null = null;
  let victimTicketId: string | null = null;

  beforeAll(async () => {
    const order = await prisma.order.create({
      data: {
        orderNumber: testId("ord").toUpperCase(),
        userId: victim.userId,
        subtotal: 100,
        total: 100,
        status: "CONFIRMED",
      },
      select: { id: true },
    });
    victimOrderId = order.id;

    // Created, not looked up. This used to be a findFirst against the victim's
    // tickets — and the victim is a throwaway actor minted seconds earlier, so
    // it always came back null and the ticket IDOR check below never ran once.
    const ticket = await prisma.supportTicket.create({
      data: {
        userId: victim.userId,
        subject: testId("idortkt"),
        status: "OPEN",
        messages: {
          create: {
            senderId: victim.userId,
            isStaff: false,
            body: "idor fixture",
            readByUser: true,
          },
        },
      },
      select: { id: true },
    });
    victimTicketId = ticket.id;
  });

  test("a customer cannot read another customer's order", async () => {
    const r = await callAction("lib/actions/orders.ts", "getOrderByIdForCustomer", [victimOrderId], {
      ip: IP,
      cookie: customer.cookie,
    });
    const leaked = !r.error && r.value != null && (r.value as { id?: string }).id === victimOrderId;
    expect(leaked, `customer read another user's order: ${describeResult(r)}`).toBe(false);
  });

  test("a customer cannot cancel another customer's order", async () => {
    const r = await callAction("lib/actions/orders.ts", "cancelOrder", [victimOrderId, "idor probe"], {
      ip: IP,
      cookie: customer.cookie,
    });
    const after = await prisma.order.findUnique({ where: { id: victimOrderId! }, select: { status: true } });
    expect(after?.status, `another user's order was cancelled: ${describeResult(r)}`).not.toBe("CANCELLED");
  });

  test("a customer cannot open a return against another customer's order", async () => {
    const r = await callAction(
      "lib/actions/returns.ts",
      "createReturnRequest",
      [{ orderId: victimOrderId, reason: "idor probe" }],
      { ip: IP, cookie: customer.cookie },
    );
    const count = await prisma.returnRequest.count({ where: { orderId: victimOrderId! } });
    expect(count, `return opened against another user's order: ${describeResult(r)}`).toBe(0);
  });

  // No skipIf: the fixture is created above, so there is nothing to skip on.
  // A skipIf here would also have been evaluated at collection time, before
  // beforeAll ran — so it would have skipped unconditionally regardless.
  test("a customer cannot read another customer's support ticket", async () => {
    expect(victimTicketId, "ticket fixture was not created").not.toBeNull();

    const r = await callAction("lib/actions/support.ts", "getTicket", [victimTicketId], {
      ip: IP,
      cookie: customer.cookie,
    });
    const leaked = !r.error && r.value != null && (r.value as { id?: string }).id === victimTicketId;
    expect(leaked, `customer read another user's ticket: ${describeResult(r)}`).toBe(false);
  });

  test("a customer cannot read another user's profile through the admin action", async () => {
    const r = await callAction("lib/actions/users.ts", "getUserById", [victim.userId], {
      ip: IP,
      cookie: customer.cookie,
    });
    const leaked = !r.error && r.value != null && (r.value as { email?: string }).email === victim.email;
    expect(leaked, `customer read another user's profile: ${describeResult(r)}`).toBe(false);
  });
});

describe("privilege escalation", () => {
  test("a customer cannot grant themselves a role through updateUserProfile", async () => {
    // Mass-assignment probe: nothing validates the shape of this argument, so
    // an extra key is worth trying.
    await callAction(
      "lib/actions/users.ts",
      "updateUserProfile",
      [{ name: testId("esc"), memberships: { create: { roleId: "x" } }, id: admin.userId }],
      { ip: IP, cookie: customer.cookie },
    );
    const roles = await prisma.membership.count({ where: { userId: customer.userId } });
    expect(roles, "customer acquired a role via updateUserProfile").toBe(0);
  });

  test("a customer cannot overwrite another user's profile", async () => {
    const before = await prisma.user.findUnique({ where: { id: victim.userId }, select: { name: true } });
    await callAction("lib/actions/users.ts", "updateUserProfile", [{ id: victim.userId, name: testId("hijack") }], {
      ip: IP,
      cookie: customer.cookie,
    });
    const after = await prisma.user.findUnique({ where: { id: victim.userId }, select: { name: true } });
    expect(after?.name, "another user's profile was overwritten").toBe(before?.name ?? null);
  });
});
