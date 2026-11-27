/**
 * The "lived-in" layer for local/dev: everything an admin, an outlet and a
 * customer would expect to find after a few weeks of trading.
 *
 *   - storefront content: offer marquee, home/shop bands, a scheduled banner,
 *     search discovery picks
 *   - commerce: delivery fees for the demo outlets, a sale, a price rule,
 *     coupons (live, first-order, outlet-scoped, scheduled, expired, paused)
 *   - gift cards (fresh, part-spent, expired)
 *   - customers: addresses in every served city, wishlists, notification
 *     preferences, My Plants, Peace Points, a support conversation
 *   - 60 days of order history across all 7 outlets (delivered, cash-on-
 *     delivery, cancelled) with deliveries, riders, payments and — for partner
 *     outlets — the itemised wallet lines and COD_CASH the real settlement writes
 *   - reviews: verified + approved, and a few waiting in moderation
 *
 * Past orders only. Live ones (offered, packing, out for delivery) hold stock
 * reservations and timers, so make those through checkout.
 *
 * Re-runnable: everything here is keyed (slugs, codes, SEED- order numbers,
 * content.seed) and replaced on each run.
 *
 * Order: bun prisma/seed.ts → bun prisma/seed-demo.ts →
 *        bun scripts/seed-test-users.ts → bun prisma/seed-world.ts
 */

// lib/settlement guards itself with "server-only", which Next aliases away and
// Bun can't resolve. Stub it, so the ledger uses the real earning formula
// rather than a copy of it.
Bun.plugin({
  name: "server-only-stub",
  setup(build) {
    build.module("server-only", () => ({ contents: "", loader: "js" }));
  },
});
const { deliveryEarning } = await import("../lib/settlement");

import { prisma } from "../lib/prisma";
import { toPaise } from "../lib/commerce/money";
import { categoryRatesOf, resolveTerms } from "../lib/commission";
import {
  LEDGER_KINDS,
  POINTS_EARNED_PER_RUPEE_SPENT,
  POINTS_EXPIRY_MONTHS,
} from "../lib/constants";

const DAY = 86_400_000;
const now = Date.now();
const daysAgo = (d: number, hour = 11) => {
  const t = new Date(now - d * DAY);
  t.setHours(hour, (d * 17) % 60, 0, 0);
  return t;
};

// Deterministic "random", so two runs produce the same history.
let s = 42;
const rnd = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];

const CUSTOMERS = ["priya", "rahul", "ananya", "vikram"].map((k) => `${k}@peacenursery.test`);

/** Which customer shops at which outlet (address in that outlet's pincode). */
const SHOPPERS: Record<string, string[]> = {
  "peace-nursery-hazaribagh": ["priya", "vikram"],
  "green-leaf-nursery": ["vikram", "priya"],
  "peace-nursery-ranchi": ["ananya", "priya"],
  "bloom-garden": ["ananya"],
  "steel-city-greens": ["rahul", "vikram"],
  "coal-town-nursery": ["rahul"],
  "bokaro-plant-house": ["ananya", "rahul"],
};

const STREETS = ["12 Lake Road", "4B Station Colony", "Flat 302, Green Residency", "88 Main Bazaar", "21 Circular Road"];

async function rule(
  slug: string,
  fields: {
    name: string;
    description: string;
    type: string;
    status: string;
    conditions?: object;
    actions: object;
    priority?: number;
    stackingStrategy?: string;
    visibility: string;
    maximumDiscount?: number;
    usageLimit?: number;
    perUserLimit?: number;
    startAt?: Date;
    endAt?: Date;
    daysOfWeek?: string[];
  },
  scopes: { scopeType: string; scopeId: string }[] = [],
  coupon?: string
) {
  const data = { conditions: {}, priority: 50, stackingStrategy: "STACK", updatedBy: "seed", ...fields };
  const r = await prisma.commerceRule.upsert({
    where: { slug },
    update: data,
    create: { slug, createdBy: "seed", ...data },
  });
  await prisma.ruleScope.deleteMany({ where: { ruleId: r.id } });
  if (scopes.length) await prisma.ruleScope.createMany({ data: scopes.map((x) => ({ ruleId: r.id, ...x })) });
  if (coupon) {
    await prisma.couponCode.upsert({
      where: { code: coupon },
      update: { ruleId: r.id },
      create: { code: coupon, ruleId: r.id },
    });
  }
  return r;
}

async function main() {
  const outlets = await prisma.outlet.findMany({ where: { slug: { in: Object.keys(SHOPPERS) } } });
  const outletBy = new Map(outlets.map((o) => [o.slug, o]));
  const users = await prisma.user.findMany({ where: { email: { in: CUSTOMERS } } });
  if (users.length !== CUSTOMERS.length) throw new Error("Run scripts/seed-test-users.ts first (customers missing).");
  const userBy = new Map(users.map((u) => [u.email!.split("@")[0], u]));
  const customerIds = users.map((u) => u.id);
  const admin = await prisma.user.findFirst({ where: { email: "admin@peacenursery.test" } });

  // ── Content ────────────────────────────────────────────────────────────
  await prisma.contentBlock.deleteMany({ where: { content: { path: ["seed"], equals: true } } });
  const block = (b: {
    type: string;
    page: string;
    title: string;
    subtitle?: string;
    image?: string;
    link?: string;
    sortOrder?: number;
    ctaLabel?: string;
    startDate?: Date;
    endDate?: Date;
    isActive?: boolean;
  }) => {
    const { ctaLabel, ...rest } = b;
    return { ...rest, content: { seed: true, ...(ctaLabel ? { ctaLabel } : {}) } };
  };
  await prisma.contentBlock.createMany({
    data: [
      block({ type: "ANNOUNCEMENT", page: "global", title: "Free local delivery above ₹999", subtitle: "Hazaribagh, from our own nursery", link: "/shop", sortOrder: 1 }),
      block({ type: "ANNOUNCEMENT", page: "global", title: "New here? WELCOME10", subtitle: "10% off your first order above ₹499", link: "/shop", sortOrder: 2 }),
      block({ type: "ANNOUNCEMENT", page: "global", title: "Now delivering in Jamshedpur, Dhanbad and Bokaro", link: "/shop", sortOrder: 3 }),
      block({ type: "PROMO", page: "home", title: "Monsoon plant sale: 15% off flowering plants", subtitle: "Hibiscus, bougainvillea and marigold, while the rain does the watering.", image: "/demo/products/hibiscus.jpg", link: "/shop?category=flowering-plants", ctaLabel: "Shop the sale", sortOrder: 1 }),
      block({ type: "SECTION", page: "home", title: "Planted in Hazaribagh, checked before it leaves", subtitle: "Every plant is potted, watered and photographed at the nursery that sends it.", image: "/demo/scenes/nursery.jpg", link: "/our-story", ctaLabel: "Our story", sortOrder: 2 }),
      block({ type: "BANNER", page: "shop", title: "Beginner picks that forgive a missed watering", subtitle: "Snake plant, ZZ and jade, the hard-to-kill three.", image: "/demo/products/zz-plant.jpg", link: "/shop?collection=beginner-picks", ctaLabel: "See beginner picks", sortOrder: 1 }),
      block({ type: "PROMO", page: "home", title: "Diwali gifting: 30% off with DIWALI30", subtitle: "Goes live next week.", image: "/demo/products/peace-lily.jpg", link: "/shop", ctaLabel: "Plan your gifts", startDate: daysAgo(-7), endDate: daysAgo(-21), sortOrder: 3 }),
      block({ type: "BANNER", page: "shop", title: "Old summer banner (inactive)", subtitle: "Kept to show an inactive block in the admin.", isActive: false, sortOrder: 9 }),
    ],
  });
  const discovery = { categorySlugs: ["indoor-plants", "flowering-plants", "succulents", "ceramic-pots"], productSlugs: ["snake-plant", "money-plant-golden", "peace-lily", "zz-plant"] };
  const existingDiscovery = await prisma.contentBlock.findFirst({ where: { type: "SEARCH_DISCOVERY", page: "search" } });
  if (existingDiscovery) await prisma.contentBlock.update({ where: { id: existingDiscovery.id }, data: { content: discovery } });
  else await prisma.contentBlock.create({ data: { type: "SEARCH_DISCOVERY", page: "search", title: "Search discovery", content: discovery } });
  console.log("  Content: 3 announcements, 5 bands (1 scheduled, 1 inactive), search picks");

  // ── Commerce rules & coupons ───────────────────────────────────────────
  const cat = async (slug: string) => (await prisma.category.findFirstOrThrow({ where: { slug, ownerOutletId: null } })).id;
  const fee = (slug: string, outlet: string, value: number) =>
    rule(`${slug}-delivery-fee`, { name: `${outletBy.get(outlet)!.name} delivery fee`, description: `₹${value} local delivery`, type: "DELIVERY_RULE", status: "ACTIVE", actions: { type: "SET_DELIVERY_FEE", value }, priority: 100, visibility: "HIDDEN" }, [{ scopeType: "OUTLET", scopeId: outletBy.get(outlet)!.id }]);
  await fee("steel-city", "steel-city-greens", 35);
  await fee("coal-town", "coal-town-nursery", 30);
  await fee("bokaro", "bokaro-plant-house", 30);

  await rule("monsoon-flowering-sale", { name: "Monsoon flowering sale", description: "15% off flowering plants", type: "PROMOTION_RULE", status: "ACTIVE", actions: { type: "PERCENT_DISCOUNT", value: 15 }, priority: 60, visibility: "AUTO_APPLIED", endAt: daysAgo(-30) }, [{ scopeType: "CATEGORY", scopeId: await cat("flowering-plants") }]);
  await rule("weekend-pots-5", { name: "Weekend pots 5% off", description: "5% off ceramic pots on Saturday and Sunday", type: "PRICE_RULE", status: "ACTIVE", actions: { type: "PERCENT_PRICE_DISCOUNT", value: 5 }, priority: 40, visibility: "VISIBLE", daysOfWeek: ["SAT", "SUN"] }, [{ scopeType: "CATEGORY", scopeId: await cat("ceramic-pots") }]);

  const minCart = (rupees: number) => ({ operator: "AND", rules: [{ field: "cart.subtotal", operator: "GREATER_THAN_OR_EQUAL", value: rupees * 100 }] });
  await rule("flat-100-over-999", { name: "₹100 off above ₹999", description: "Flat ₹100 off carts of ₹999 or more", type: "COUPON_RULE", status: "ACTIVE", conditions: minCart(999), actions: { type: "FLAT_DISCOUNT", value: 100 }, visibility: "COUPON_REQUIRED", usageLimit: 500, perUserLimit: 3 }, [], "FLAT100");
  await rule("first-order-green20", { name: "First order 20%", description: "20% off the first order, up to ₹300", type: "COUPON_RULE", status: "ACTIVE", conditions: { operator: "AND", rules: [{ field: "user.isFirstOrder", operator: "EQUALS", value: true }] }, actions: { type: "PERCENT_DISCOUNT", value: 20 }, visibility: "COUPON_REQUIRED", maximumDiscount: 300, perUserLimit: 1 }, [], "GREEN20");
  await rule("steel-city-launch", { name: "Steel City launch ₹50 off", description: "₹50 off orders from Steel City Greens (outlet-scoped)", type: "COUPON_RULE", status: "ACTIVE", conditions: minCart(399), actions: { type: "FLAT_DISCOUNT", value: 50 }, visibility: "COUPON_REQUIRED", usageLimit: 200 }, [{ scopeType: "OUTLET", scopeId: outletBy.get("steel-city-greens")!.id }], "STEEL50");
  await rule("diwali-30", { name: "Diwali 30%", description: "30% off, up to ₹500 (scheduled)", type: "COUPON_RULE", status: "SCHEDULED", conditions: minCart(799), actions: { type: "PERCENT_DISCOUNT", value: 30 }, visibility: "COUPON_REQUIRED", maximumDiscount: 500, startAt: daysAgo(-7), endAt: daysAgo(-21) }, [], "DIWALI30");
  await rule("summer-25-expired", { name: "Summer 25% (expired)", description: "Ran in May", type: "COUPON_RULE", status: "EXPIRED", actions: { type: "PERCENT_DISCOUNT", value: 25 }, visibility: "COUPON_REQUIRED", startAt: daysAgo(180), endAt: daysAgo(150) }, [], "SUMMER25");
  await rule("bulk-paused", { name: "Bulk buyer 10% (paused)", description: "Paused while finance reviews margins", type: "COUPON_RULE", status: "PAUSED", conditions: { operator: "AND", rules: [{ field: "cart.totalQuantity", operator: "GREATER_THAN_OR_EQUAL", value: 10 }] }, actions: { type: "PERCENT_DISCOUNT", value: 10 }, visibility: "COUPON_REQUIRED" }, [], "BULK10");
  console.log("  Rules: 3 delivery fees, sale, weekend price rule, 6 coupons (FLAT100 GREEN20 STEEL50 DIWALI30 SUMMER25 BULK10)");

  // ── Customers ──────────────────────────────────────────────────────────
  const seedOrders = await prisma.order.findMany({ where: { orderNumber: { startsWith: "SEED-" } }, select: { id: true, deliveries: { select: { id: true } } } });
  const seedDeliveryIds = seedOrders.flatMap((o) => o.deliveries.map((d) => d.id));
  await prisma.outletLedgerEntry.deleteMany({ where: { deliveryId: { in: seedDeliveryIds } } });
  await prisma.order.deleteMany({ where: { id: { in: seedOrders.map((o) => o.id) } } });
  await prisma.pointsLedger.deleteMany({ where: { userId: { in: customerIds } } });
  await prisma.address.deleteMany({ where: { userId: { in: customerIds } } });
  await prisma.userPlant.deleteMany({ where: { userId: { in: customerIds } } });
  await prisma.supportTicket.deleteMany({ where: { userId: { in: customerIds } } });
  await prisma.wishlistItem.deleteMany({ where: { userId: { in: customerIds } } });
  await prisma.review.deleteMany({ where: { userId: { in: customerIds } } });

  // One address per (customer, outlet pincode); the first is the default.
  const addressFor = new Map<string, string>();
  for (const [slug, keys] of Object.entries(SHOPPERS)) {
    const o = outletBy.get(slug)!;
    for (const key of keys) {
      const u = userBy.get(key)!;
      const k = `${key}|${o.pincode}`;
      if (addressFor.has(k)) continue;
      const first = ![...addressFor.keys()].some((x) => x.startsWith(`${key}|`));
      const a = await prisma.address.create({
        data: { userId: u.id, label: first ? "Home" : "Office", name: u.name!, phone: `98${String(7000_0000 + addressFor.size * 1311).slice(0, 8)}`, addressLine1: pick(STREETS), landmark: "the post office", city: o.city, state: o.state, pincode: o.pincode, latitude: o.latitude, longitude: o.longitude, isDefault: first },
      });
      addressFor.set(k, a.id);
    }
  }

  for (const u of users) {
    await prisma.notificationPreference.upsert({ where: { userId: u.id }, update: {}, create: { userId: u.id, sms: u.email!.startsWith("rahul"), marketing: !u.email!.startsWith("vikram") } });
    await prisma.pointsLedger.create({ data: { userId: u.id, delta: 100, reason: "ADMIN_ADJUSTMENT", note: "Welcome bonus", expiresAt: new Date(now + 300 * DAY) } });
  }

  const published = await prisma.product.findMany({ where: { status: "PUBLISHED", slug: { not: { startsWith: "pntest" } } }, select: { id: true, slug: true } });
  const productId = new Map(published.map((p) => [p.slug, p.id]));
  for (const [key, slugs] of Object.entries({ priya: ["peace-lily", "areca-palm", "ceramic-planter-botanical-green"], rahul: ["steel-city-fiddle-leaf-fig", "zz-plant"], ananya: ["bloom-garden-phalaenopsis-orchid", "jade-plant", "bokaro-cactus-trio"], vikram: ["bougainvillea"] })) {
    for (const slug of slugs) if (productId.has(slug)) await prisma.wishlistItem.create({ data: { userId: userBy.get(key)!.id, productId: productId.get(slug)! } });
  }

  const plant = (key: string, slug: string, nickname: string, interval: number, lastDaysAgo: number) =>
    prisma.userPlant.create({ data: { userId: userBy.get(key)!.id, productId: productId.get(slug) ?? null, nickname, acquiredAt: daysAgo(40), wateringIntervalDays: interval, lastWateredAt: daysAgo(lastDaysAgo), nextWaterAt: new Date(daysAgo(lastDaysAgo).getTime() + interval * DAY) } });
  await plant("priya", "snake-plant", "Sheru", 14, 10);
  await plant("priya", "money-plant-golden", "Bedroom vine", 7, 8);
  await plant("rahul", "steel-city-aloe-vera", "Aloe on the sill", 10, 3);
  await plant("ananya", "bokaro-spider-plant", "Spidey", 5, 6);

  // ── Gift cards ─────────────────────────────────────────────────────────
  const gift = (code: string, amount: number, extra: { status?: string; expiresAt?: Date; issuedToEmail?: string; note?: string }) =>
    prisma.giftCard.upsert({ where: { code }, update: { initialAmount: amount, ...extra }, create: { code, initialAmount: amount, createdBy: admin?.id, ...extra } });
  await gift("PNGIFT-0500-TEST", 500, { issuedToEmail: "priya@peacenursery.test", note: "Birthday gift", expiresAt: new Date(now + 365 * DAY) });
  const partSpent = await gift("PNGIFT-1000-TEST", 1000, { issuedToEmail: "rahul@peacenursery.test", note: "Corporate Diwali batch", expiresAt: new Date(now + 200 * DAY) });
  await gift("PNGIFT-0250-OLD", 250, { status: "EXPIRED", expiresAt: daysAgo(10), note: "Expired, for testing" });
  await prisma.giftCardTransaction.deleteMany({ where: { giftCardId: partSpent.id } });
  console.log("  Customers: addresses, wishlists, plants, points, prefs; 3 gift cards");

  // ── Order history ──────────────────────────────────────────────────────
  const riders = await prisma.membership.findMany({ where: { role: { slug: "RIDER" } }, select: { userId: true, outletId: true } });
  const riderOf = new Map(riders.map((r) => [r.outletId, r.userId]));
  let n = 0;
  let delivered = 0;
  const bought: { userId: string; productId: string; at: Date }[] = [];

  for (const [slug, keys] of Object.entries(SHOPPERS)) {
    const o = outletBy.get(slug)!;
    const stock = await prisma.inventory.findMany({
      where: { outletId: o.id, listingStatus: "APPROVED", available: { gt: 0 }, variant: { isActive: true, product: { status: "PUBLISHED" } } },
      select: { supplyPrice: true, variant: { select: { id: true, name: true, sku: true, price: true, product: { select: { id: true, name: true, kind: true, commissionPercent: true, commissionFlat: true, commissionMin: true, commissionMax: true, categories: { where: { category: { ownerOutletId: null } }, select: { category: { select: { commissionRate: true, parent: { select: { commissionRate: true } } } } } } } } } } },
    });
    if (!stock.length) continue;

    for (let i = 0; i < 12; i++) {
      n++;
      const key = keys[i % keys.length];
      const user = userBy.get(key)!;
      const placed = daysAgo(2 + Math.floor(rnd() * 58), 9 + Math.floor(rnd() * 10));
      const roll = rnd();
      const cancelled = roll < 0.12;
      const cod = !cancelled && roll > 0.8 && o.codEnabled;

      const lines = [...new Set([pick(stock), pick(stock)])].map((inv) => {
        const qty = 1 + Math.floor(rnd() * 2);
        const price = Number(inv.variant.price);
        return { inv, qty, price };
      });
      const subtotal = lines.reduce((a, l) => a + l.price * l.qty, 0);
      const feeRupees = subtotal >= 999 ? 0 : o.type === "OWN" ? 40 : 30;
      const total = subtotal + feeRupees;
      const at = (h: number) => new Date(placed.getTime() + h * 3_600_000);
      const status = cancelled ? "CANCELLED" : "DELIVERED";
      const rider = riderOf.get(o.id) ?? null;

      const order = await prisma.order.create({
        data: {
          orderNumber: `SEED-${String(n).padStart(4, "0")}`,
          deliveryOtp: "1234",
          userId: user.id,
          addressId: addressFor.get(`${key}|${o.pincode}`),
          status,
          subtotal,
          deliveryFee: feeRupees,
          total,
          inventoryStatus: cancelled ? "RELEASED" : "CAPTURED",
          createdAt: placed,
          deliveredAt: cancelled ? null : at(26),
          cancelledAt: cancelled ? at(1) : null,
          cancellationReason: cancelled ? "Ordered the wrong size" : null,
          statusEvents: {
            create: (cancelled ? ["PENDING", "CANCELLED"] : ["PENDING", "CONFIRMED", "PROCESSING", "PACKED", "OUT_FOR_DELIVERY", "DELIVERED"]).map((st, k) => ({ status: st, createdAt: at(k === 5 ? 26 : k * 2) })),
          },
          payments: cod || cancelled ? undefined : { create: { amount: total, status: "CAPTURED", method: "upi", gatewayOrderId: `pn_seed_${n}`, gatewayPaymentId: `cf_pay_seed_${n}`, createdAt: placed } },
        },
      });
      const delivery = await prisma.delivery.create({
        data: {
          orderId: order.id,
          outletId: o.id,
          mode: "LOCAL",
          status: cancelled ? "CANCELLED" : "DELIVERED",
          fee: feeRupees,
          etaDaysMin: 1,
          etaDaysMax: 2,
          acceptedAt: cancelled ? null : at(1),
          deliveredAt: cancelled ? null : at(26),
          closeReason: cancelled ? "Cancelled by customer" : null,
          riderId: cancelled ? null : rider,
          attempts: cancelled ? 0 : 1,
          createdAt: placed,
        },
      });
      for (const l of lines) {
        const partnerPlatform = o.type === "PARTNER" && l.inv.variant.product.kind === "PLATFORM";
        await prisma.orderItem.create({
          data: {
            orderId: order.id,
            deliveryId: delivery.id,
            variantId: l.inv.variant.id,
            name: `${l.inv.variant.product.name} — ${l.inv.variant.name}`,
            sku: l.inv.variant.sku,
            price: l.price,
            effectivePrice: l.price,
            quantity: l.qty,
            total: l.price * l.qty,
            outletId: o.id,
            kind: l.inv.variant.product.kind,
            supplyPrice: partnerPlatform ? l.inv.supplyPrice : null,
            cancelledAt: cancelled ? at(1) : null,
          },
        });
        if (!cancelled) bought.push({ userId: user.id, productId: l.inv.variant.product.id, at: at(26) });
      }
      if (cancelled) continue;
      delivered++;

      if (cod && rider) {
        await prisma.cashCollection.create({ data: { deliveryId: delivery.id, outletId: o.id, riderId: rider, amount: total, mode: "CASH", depositedAt: at(30), confirmedBy: rider, createdAt: at(26) } });
      }
      await prisma.pointsLedger.create({
        data: { userId: user.id, delta: Math.floor(subtotal * POINTS_EARNED_PER_RUPEE_SPENT), reason: "EARNED_ORDER", orderId: order.id, createdAt: at(26), expiresAt: new Date(at(26).getTime() + POINTS_EXPIRY_MONTHS * 30 * DAY) },
      });

      // What lib/settlement.ts settleDelivery would book: the itemised wallet
      // lines, withdrawable after the return window (7 days, to be safe).
      // Withdrawals are left for the real flow.
      if (o.type === "PARTNER") {
        const result = deliveryEarning(
          lines.map((l) => ({
            kind: l.inv.variant.product.kind,
            unitPaise: toPaise(l.price),
            quantity: l.qty,
            supplyPaise: l.inv.supplyPrice == null ? null : toPaise(Number(l.inv.supplyPrice)),
            terms: resolveTerms(l.inv.variant.product, categoryRatesOf(l.inv.variant.product.categories)),
          })),
          toPaise(feeRupees),
          !cod
        );
        const releaseAt = new Date(at(26).getTime() + 7 * DAY);
        for (const s of result.statement.filter((s) => s.amount !== 0)) {
          await prisma.outletLedgerEntry.create({ data: { outletId: o.id, deliveryId: delivery.id, kind: s.kind, amount: s.amount, key: `${s.kind}:${delivery.id}`, releaseAt, createdAt: at(26) } });
        }
        if (cod) await prisma.outletLedgerEntry.create({ data: { outletId: o.id, deliveryId: delivery.id, kind: LEDGER_KINDS.COD_CASH, amount: -toPaise(total), key: `${LEDGER_KINDS.COD_CASH}:${delivery.id}`, releaseAt, createdAt: at(26) } });
      }
    }
  }
  console.log(`  Orders: ${n} over 60 days (${delivered} delivered, ${n - delivered} cancelled), ledger for partner outlets`);

  // ── Live deliveries, for the outlet and rider screens ──────────────────
  // Stock counts as already taken (inventoryStatus CAPTURED, no movements),
  // so these can be completed or cancelled without touching inventory.
  // Out-for-delivery ones use OTP 1234 so a tester can finish them.
  // Together they put every state on each nursery's rider screen (sign in
  // as rider.<outlet>@peacenursery.test): being packed, to pick up (prepaid
  // and cash), on the way (prepaid and cash) and cash in hand.
  const LIVE: { status: string; orderStatus: string; rider: boolean; pay: "upi" | "credit_card" | "COD" }[] = [
    { status: "ACCEPTED", orderStatus: "CONFIRMED", rider: false, pay: "upi" },
    { status: "READY", orderStatus: "PACKED", rider: true, pay: "upi" },
    { status: "READY", orderStatus: "PACKED", rider: true, pay: "COD" },
    { status: "OUT_FOR_DELIVERY", orderStatus: "OUT_FOR_DELIVERY", rider: true, pay: "credit_card" },
    { status: "PREPARING", orderStatus: "PROCESSING", rider: true, pay: "upi" },
    { status: "OUT_FOR_DELIVERY", orderStatus: "OUT_FOR_DELIVERY", rider: true, pay: "COD" },
    // Delivered an hour ago, cash still with the rider ("Cash in hand").
    { status: "DELIVERED", orderStatus: "DELIVERED", rider: true, pay: "COD" },
  ];
  let live = 0;
  for (const [slug, keys] of Object.entries(SHOPPERS)) {
    const o = outletBy.get(slug)!;
    const rider = riderOf.get(o.id);
    const stock = await prisma.inventory.findMany({
      where: { outletId: o.id, listingStatus: "APPROVED", available: { gt: 0 }, variant: { isActive: true, product: { status: "PUBLISHED" } } },
      select: { supplyPrice: true, variant: { select: { id: true, name: true, sku: true, price: true, product: { select: { name: true, kind: true } } } } },
    });
    if (!stock.length || !rider) continue;
    for (const [i, l] of LIVE.entries()) {
      if (l.pay === "COD" && !o.codEnabled) continue;
      // A partner's delivered order would also need its wallet lines; the
      // history above covers those. Keep this one to our own nurseries.
      if (l.status === "DELIVERED" && o.type !== "OWN") continue;
      const done = l.status === "DELIVERED";
      n++;
      live++;
      const key = keys[i % keys.length];
      const lines = [...new Set([pick(stock), pick(stock)])].map((inv) => ({ inv, qty: 1 + (i % 2), price: Number(inv.variant.price) }));
      const subtotal = lines.reduce((a, x) => a + x.price * x.qty, 0);
      const feeRupees = subtotal >= 999 ? 0 : o.type === "OWN" ? 40 : 30;
      const total = subtotal + feeRupees;
      const placed = new Date(now - (9 - i) * 3_600_000);
      const order = await prisma.order.create({
        data: {
          orderNumber: `SEED-${String(n).padStart(4, "0")}`,
          deliveryOtp: "1234",
          userId: userBy.get(key)!.id,
          addressId: addressFor.get(`${key}|${o.pincode}`),
          status: l.orderStatus,
          subtotal,
          deliveryFee: feeRupees,
          total,
          inventoryStatus: "CAPTURED",
          notes: i === 1 ? "Ring the bell twice, dog is friendly." : null,
          createdAt: placed,
          deliveredAt: done ? new Date(now - 3_600_000) : null,
          statusEvents: { create: [{ status: "PENDING", createdAt: placed }, { status: l.orderStatus, createdAt: new Date(placed.getTime() + 3_600_000) }] },
          payments: {
            create:
              l.pay === "COD"
                ? { amount: total, status: done ? "CAPTURED" : "PENDING", method: "COD", createdAt: placed }
                : { amount: total, status: "CAPTURED", method: l.pay, gatewayOrderId: `pn_seed_${n}`, gatewayPaymentId: `cf_pay_seed_${n}`, createdAt: placed },
          },
        },
      });
      const delivery = await prisma.delivery.create({
        data: {
          orderId: order.id,
          outletId: o.id,
          mode: "LOCAL",
          status: l.status,
          fee: feeRupees,
          etaDaysMin: 0,
          etaDaysMax: 1,
          acceptedAt: new Date(placed.getTime() + 1_800_000),
          riderId: l.rider ? rider : null,
          otp: l.status === "OUT_FOR_DELIVERY" ? "1234" : null,
          attempts: l.status === "OUT_FOR_DELIVERY" || done ? 1 : 0,
          deliveredAt: done ? new Date(now - 3_600_000) : null,
          createdAt: placed,
        },
      });
      if (done && rider) {
        await prisma.cashCollection.create({ data: { deliveryId: delivery.id, outletId: o.id, riderId: rider, amount: total, mode: "CASH", createdAt: new Date(now - 3_600_000) } });
      }
      for (const x of lines) {
        await prisma.orderItem.create({
          data: {
            orderId: order.id,
            deliveryId: delivery.id,
            variantId: x.inv.variant.id,
            name: `${x.inv.variant.product.name} — ${x.inv.variant.name}`,
            sku: x.inv.variant.sku,
            price: x.price,
            effectivePrice: x.price,
            quantity: x.qty,
            total: x.price * x.qty,
            outletId: o.id,
            kind: x.inv.variant.product.kind,
            supplyPrice: o.type === "PARTNER" && x.inv.variant.product.kind === "PLATFORM" ? x.inv.supplyPrice : null,
          },
        });
      }
    }
  }
  console.log(`  Live: ${live} deliveries (awaiting rider, packing, ready for pickup and out for delivery — prepaid and COD, OTP 1234 — and cash in hand)`);

  // Rahul spent ₹400 of his ₹1000 gift card on his first delivered order.
  const rahulOrder = await prisma.order.findFirst({ where: { userId: userBy.get("rahul")!.id, status: "DELIVERED" }, orderBy: { createdAt: "asc" } });
  if (rahulOrder) await prisma.giftCardTransaction.create({ data: { giftCardId: partSpent.id, userId: rahulOrder.userId, orderId: rahulOrder.id, amount: -400, reason: "SPEND", createdAt: rahulOrder.createdAt } });

  // ── Reviews ────────────────────────────────────────────────────────────
  const COMMENTS: [number, string, string][] = [
    [5, "Arrived healthy", "Well packed, soil still moist, not a single broken leaf."],
    [5, "Better than the photos", "Bigger than I expected for the price. Already a new leaf."],
    [4, "Good plant, slow delivery", "Plant is lovely. Came a day later than the estimate."],
    [4, "Happy so far", "Settled in after a few days of drooping. Care card helped."],
    [3, "Okay", "Pot had a small chip. Plant itself is fine."],
  ];
  const seen = new Set<string>();
  let reviews = 0;
  for (const b of bought) {
    const k = `${b.userId}|${b.productId}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const [rating, title, comment] = COMMENTS[reviews % COMMENTS.length];
    // Every fifth waits in the moderation queue.
    await prisma.review.create({ data: { userId: b.userId, productId: b.productId, rating, title, comment, images: [], isVerified: true, isApproved: reviews % 5 !== 4, createdAt: new Date(b.at.getTime() + 3 * DAY) } });
    reviews++;
  }
  console.log(`  Reviews: ${reviews} (${Math.floor(reviews / 5)} pending moderation)`);

  // ── Support ────────────────────────────────────────────────────────────
  const support = await prisma.user.findFirst({ where: { email: "support@peacenursery.test" } });
  const pOrder = await prisma.order.findFirst({ where: { userId: userBy.get("priya")!.id, status: "DELIVERED" }, orderBy: { createdAt: "desc" } });
  await prisma.supportTicket.create({
    data: {
      userId: userBy.get("priya")!.id,
      orderId: pOrder?.id,
      subject: "Leaves turning yellow after a week",
      status: "WAITING_CUSTOMER",
      assignedTo: support?.id,
      messages: {
        create: [
          { senderId: userBy.get("priya")!.id, body: "Two lower leaves have gone yellow. Am I overwatering?", readByStaff: true, createdAt: daysAgo(3) },
          ...(support ? [{ senderId: support.id, isStaff: true, body: "Lower leaves yellowing in the first weeks is usually the plant adjusting. Could you send a photo of the soil?", createdAt: daysAgo(2) }] : []),
        ],
      },
    },
  });
  await prisma.supportTicket.create({
    data: {
      userId: userBy.get("ananya")!.id,
      subject: "Do you deliver to Dhanbad?",
      status: "OPEN",
      messages: { create: [{ senderId: userBy.get("ananya")!.id, body: "Planning to send a plant to my parents in Dhanbad.", createdAt: daysAgo(1) }] },
    },
  });
  // Outlet → Peace Nursery, answered.
  const steel = outletBy.get("steel-city-greens")!;
  const steelOwner = await prisma.user.findFirst({ where: { email: "steelcity@peacenursery.test" } });
  await prisma.supportTicket.deleteMany({ where: { outletId: steel.id } });
  if (steelOwner) {
    await prisma.supportTicket.create({
      data: {
        userId: steelOwner.id,
        outletId: steel.id,
        subject: "Payout question",
        status: "WAITING_CUSTOMER",
        assignedTo: support?.id,
        messages: {
          create: [
            { senderId: steelOwner.id, body: "Our earnings show as not sent yet. When do payouts start?", readByUser: true, createdAt: daysAgo(2) },
            ...(support ? [{ senderId: support.id, isStaff: true, body: "Ask for a withdrawal from Earnings once your first orders are past the return window. Our finance team pays it by bank transfer or UPI.", readByStaff: true, createdAt: daysAgo(1) }] : []),
          ],
        },
      },
    });
  }

  // Customer ↔ rider chat on one live drop.
  const onRoad = await prisma.delivery.findFirst({
    where: { status: "OUT_FOR_DELIVERY", riderId: { not: null }, order: { orderNumber: { startsWith: "SEED-" } } },
    select: { id: true, riderId: true, order: { select: { userId: true } } },
  });
  if (onRoad) {
    await prisma.deliveryMessage.createMany({
      data: [
        { deliveryId: onRoad.id, senderId: onRoad.riderId!, fromRider: true, body: "I'm on the way", createdAt: new Date(now - 20 * 60_000), readAt: new Date(now - 18 * 60_000) },
        { deliveryId: onRoad.id, senderId: onRoad.order.userId, fromRider: false, body: "Please leave it with the guard", createdAt: new Date(now - 15 * 60_000) },
      ],
    });
  }
  console.log("  Support: 2 customer tickets, 1 outlet ticket, 1 rider chat");
}

main()
  .then(() => console.log("World seeded."))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
