/**
 * What the catalogue shows must be what checkout accepts.
 *
 * A private world at a pincode nobody else serves: own outlet A and partner
 * B deliver there. The grid filter (catalogueVariants) is checked against the
 * router (route()) for the margin rule, bundles and per-size stock; the
 * no-pincode coverage against paused outlets; addToCart against unpublished
 * products.
 *
 * Everything is created under the pntest_ namespace and removed in afterAll.
 */

import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import { prisma } from "@/lib/prisma";
import { route } from "@/lib/routing";
import { resolveCoverage, type Coverage } from "@/lib/coverage";
import { getProducts } from "@/lib/products";
import { catalogueVariants, nationalCoverage, supplyPriceViable } from "@/lib/delivery-availability";
import { callAction } from "../harness/action";
import { fileIp } from "../harness/net";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { testId } from "../harness/env";

const IP = fileIp(import.meta.url);
const PIN = "799981";

const outletIds: string[] = [];
const productIds: string[] = [];
let A = "";
let B = "";
let coverage: Coverage;
let customer: Actor | undefined;

async function makeOutlet(label: string, data: Record<string, unknown>) {
  const name = testId(label);
  const outlet = await prisma.outlet.create({
    data: {
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      type: "OWN",
      status: "ACTIVE",
      addressLine1: "1 Test Row",
      city: "Testpur",
      state: "Jharkhand",
      pincode: PIN,
      ...data,
    },
    select: { id: true },
  });
  outletIds.push(outlet.id);
  return outlet.id;
}

const area = { create: { name: "Test area", mode: "PINCODES", pincodes: [PIN], etaDaysMin: 1, etaDaysMax: 2 } };

/** A platform product with one variant per size: [name, price, stock rows]. */
async function makeProduct(
  label: string,
  sizes: Array<[string, number, Array<{ outletId: string; available: number; supplyPrice?: number }>]>,
  extra: { status?: string; isBundle?: boolean } = {}
) {
  const slug = testId(label).toLowerCase();
  const product = await prisma.product.create({
    data: {
      name: slug,
      slug,
      status: extra.status ?? "PUBLISHED",
      kind: "PLATFORM",
      variants: {
        create: sizes.map(([name, price], i) => ({
          name,
          sku: `${slug}-${i}`.toUpperCase(),
          price,
          sortOrder: i,
          isBundle: extra.isBundle ?? false,
        })),
      },
    },
    include: { variants: { orderBy: { sortOrder: "asc" } } },
  });
  productIds.push(product.id);
  for (const [i, [, , stock]] of sizes.entries()) {
    for (const s of stock) {
      await prisma.inventory.create({
        data: { variantId: product.variants[i].id, outletId: s.outletId, available: s.available, supplyPrice: s.supplyPrice },
      });
    }
  }
  return { productId: product.id, variantIds: product.variants.map((v) => v.id) };
}

async function bundleOf(label: string, components: string[]) {
  const { productId, variantIds } = await makeProduct(label, [["Set", 900, []]], { isBundle: true });
  await prisma.bundleComponent.createMany({
    data: components.map((componentVariantId) => ({ bundleVariantId: variantIds[0], componentVariantId, quantity: 1 })),
  });
  return { productId, variantId: variantIds[0] };
}

/** Does the visitor's grid list this product? */
async function listed(productId: string): Promise<boolean> {
  return (await prisma.product.count({ where: { id: productId, variants: { some: await catalogueVariants(coverage) } } })) > 0;
}

const line = (variantId: string, unitPrice: number, isBundle = false) => ({
  variantId,
  quantity: 1,
  isBundle,
  unitPrice: unitPrice * 100,
  productName: variantId,
  product: { kind: "PLATFORM", ownerOutletId: null, deliveryRestriction: "NONE" },
});

const w = {
  cheap: { productId: "", variantIds: [] as string[] },
  thin: { productId: "", variantIds: [] as string[] },
  sizes: { productId: "", variantIds: [] as string[] },
  draft: { productId: "", variantIds: [] as string[] },
  bundleOk: { productId: "", variantId: "" },
  bundleMissing: { productId: "", variantId: "" },
  bundleSplit: { productId: "", variantId: "" },
};

beforeAll(async () => {
  A = await makeOutlet("cat-a", { type: "OWN", serviceAreas: area });
  B = await makeOutlet("cat-b", { type: "PARTNER", serviceAreas: area });

  // Partner B on supply price: 100 of 300 leaves a margin, 295 of 300 doesn't.
  w.cheap = await makeProduct("cat-cheap", [["M", 300, [{ outletId: B, available: 5, supplyPrice: 100 }]]]);
  w.thin = await makeProduct("cat-thin", [["M", 300, [{ outletId: B, available: 5, supplyPrice: 295 }]]]);
  // The cheapest size is out of stock; only the dearer one can be bought.
  w.sizes = await makeProduct("cat-sizes", [
    ["S", 100, []],
    ["L", 500, [{ outletId: A, available: 3 }]],
  ]);
  w.draft = await makeProduct("cat-draft", [["M", 200, [{ outletId: A, available: 5 }]]], { status: "DRAFT" });

  const parts = await makeProduct("cat-parts", [
    ["pot", 50, [{ outletId: A, available: 5 }]],
    ["soil", 50, [{ outletId: A, available: 5 }]],
    ["none", 50, []],
    ["only-b", 50, [{ outletId: B, available: 5 }]],
  ]);
  const [pot, soil, none, onlyB] = parts.variantIds;
  w.bundleOk = await bundleOf("cat-bundle-ok", [pot, soil]);
  w.bundleMissing = await bundleOf("cat-bundle-missing", [pot, none]);
  w.bundleSplit = await bundleOf("cat-bundle-split", [pot, onlyB]);

  coverage = await resolveCoverage(PIN);
}, 60_000);

afterAll(async () => {
  if (customer) await destroyActor(customer);
  // Components hold a non-cascading key to their variants.
  await prisma.bundleComponent.deleteMany({ where: { bundleVariant: { productId: { in: productIds } } } });
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await prisma.outlet.deleteMany({ where: { id: { in: outletIds } } });
}, 60_000);

describe("1. the margin rule", () => {
  test("supplyPriceViable is route()'s rule: partner, platform, supply price only", () => {
    const partner = (supplyPrice: number | null) => ({ outletType: "PARTNER", supplyPrice });
    expect(supplyPriceViable({ kind: "PLATFORM" }, partner(100), 30_000)).toBe(true);
    expect(supplyPriceViable({ kind: "PLATFORM" }, partner(295), 30_000)).toBe(false);
    expect(supplyPriceViable({ kind: "PLATFORM" }, partner(null), 30_000)).toBe(true);
    expect(supplyPriceViable({ kind: "PLATFORM" }, { outletType: "OWN", supplyPrice: 295 }, 30_000)).toBe(true);
    expect(supplyPriceViable({ kind: "PLATFORM", commissionPercent: 10 }, partner(295), 30_000)).toBe(true);
    expect(supplyPriceViable({ kind: "OUTLET" }, partner(295), 30_000)).toBe(true);
  });

  test("a partner row below margin is not listed, and route() refuses it too", async () => {
    expect(await listed(w.cheap.productId)).toBe(true);
    expect(await listed(w.thin.productId)).toBe(false);

    const plan = await route([line(w.cheap.variantIds[0], 300), line(w.thin.variantIds[0], 300)], coverage);
    expect(plan.unavailable.map((u) => u.variantId)).toEqual([w.thin.variantIds[0]]);
  });
});

describe("5. nationalCoverage()", () => {
  test("leaves out a courier outlet its owner has paused", async () => {
    const open = await makeOutlet("cat-courier-open", { courierEnabled: true });
    const paused = await makeOutlet("cat-courier-paused", {
      courierEnabled: true,
      pausedUntil: new Date(Date.now() + 86_400_000),
    });
    const ids = (await nationalCoverage()).courier.map((o) => o.id);
    expect(ids).toContain(open);
    expect(ids).not.toContain(paused);
  });
});

describe("6. card prices", () => {
  test("a listed product carries only its in-stock sizes, so 'from' is a buyable price", async () => {
    const { data } = await getProducts({
      available: await catalogueVariants(coverage),
      search: (await prisma.product.findUniqueOrThrow({ where: { id: w.sizes.productId } })).name,
      withTotal: false,
    });
    const product = data.find((p) => p.id === w.sizes.productId);
    expect(product?.variants.map((v) => v.id)).toEqual([w.sizes.variantIds[1]]);
    expect(Math.min(...product!.variants.map((v) => Number(v.price)))).toBe(500);
  });
});

describe("7. bundles", () => {
  test("listed only when one outlet holds every component, as route() needs", async () => {
    expect(await listed(w.bundleOk.productId)).toBe(true);
    expect(await listed(w.bundleMissing.productId)).toBe(false);
    expect(await listed(w.bundleSplit.productId)).toBe(false);

    const plan = await route(
      [line(w.bundleOk.variantId, 900, true), line(w.bundleMissing.variantId, 900, true), line(w.bundleSplit.variantId, 900, true)],
      coverage
    );
    expect(plan.unavailable.map((u) => u.variantId).sort()).toEqual(
      [w.bundleMissing.variantId, w.bundleSplit.variantId].sort()
    );
  });
});

describe("9. addToCart", () => {
  test("refuses a size of an unpublished product", async () => {
    customer = await makeActor("catcustomer");
    const r = await callAction("lib/actions/cart.ts", "addToCart", [w.draft.variantIds[0], 1], {
      cookie: customer.cookie,
      ip: IP,
    });
    expect(r.error?.message ?? "").toContain("no longer available");
    expect(await prisma.cartItem.count({ where: { variantId: w.draft.variantIds[0] } })).toBe(0);
  });
});
