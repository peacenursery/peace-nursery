/**
 * The outlet panel (/outlet/*) and its actions.
 *
 * The property that matters most here is isolation (PRD §16): a member of one
 * outlet must not read or change another outlet's rows by editing a slug or
 * an id. Every outlet action resolves the outlet through the caller's own
 * membership, and every other id is looked up together with that outlet —
 * this tier proves both from the outside, over real HTTP with real sessions.
 *
 * It also walks the review loop end to end: an outlet product starts hidden,
 * a partner listing starts unsellable, and the platform's decision flips them.
 *
 * Everything is created under the pntest_ namespace and removed in afterAll.
 */

import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import { prisma } from "@/lib/prisma";
import { callAction, isUnauthorized } from "../harness/action";
import { renderCheck, explain } from "../harness/render";
import { fileIp } from "../harness/net";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { testId } from "../harness/env";

const IP = fileIp(import.meta.url);
const FILE = "lib/actions/outlet.ts";

let ownerA: Actor;
let staffA: Actor;
let ownerB: Actor;
let customer: Actor;
let admin: Actor;

const outlets: { id: string; slug: string }[] = [];
let A = { id: "", slug: "" };
let B = { id: "", slug: "" };
let categoryId = "";
let platformVariantId = "";
let productOfB = { id: "", variantId: "" };

async function makeOutlet(label: string) {
  const name = testId(label);
  const outlet = await prisma.outlet.create({
    data: {
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      type: "PARTNER",
      status: "ACTIVE",
      addressLine1: "1 Test Row",
      city: "Hazaribagh",
      state: "Jharkhand",
      pincode: "825301",
    },
    select: { id: true, slug: true },
  });
  outlets.push(outlet);
  return outlet;
}

async function join(actor: Actor, outletId: string, roleSlug: string) {
  const role = await prisma.role.findUniqueOrThrow({ where: { slug: roleSlug } });
  await prisma.membership.create({ data: { userId: actor.userId, roleId: role.id, outletId } });
}

const content = (name: string, images: string[] = []) => ({
  name,
  platformCategoryId: categoryId,
  outletCategoryId: null,
  deliveryRestriction: "NONE",
  images,
});

beforeAll(async () => {
  [ownerA, staffA, ownerB, customer, admin] = await Promise.all([
    makeActor("outletownera"),
    makeActor("outletstaffa"),
    makeActor("outletownerb"),
    makeActor("outletcustomer"),
    makeActor("outletadmin", "SUPER_ADMIN"),
  ]);
  A = await makeOutlet("outlet-a");
  B = await makeOutlet("outlet-b");
  await join(ownerA, A.id, "OUTLET_OWNER");
  await join(staffA, A.id, "OUTLET_STAFF");
  await join(ownerB, B.id, "OUTLET_OWNER");

  categoryId = (await prisma.category.findFirstOrThrow({ where: { ownerOutletId: null } })).id;
  platformVariantId = (
    await prisma.productVariant.findFirstOrThrow({
      where: { isActive: true, isBundle: false, product: { kind: "PLATFORM", status: "PUBLISHED" } },
    })
  ).id;

  // A product of B's, made directly, for the cross-outlet attempts.
  const slug = testId("b-product");
  const product = await prisma.product.create({
    data: {
      name: slug,
      slug,
      kind: "OUTLET",
      ownerOutletId: B.id,
      status: "PUBLISHED",
      variants: { create: { name: "One", sku: slug.toUpperCase(), price: 100 } },
    },
    include: { variants: true },
  });
  productOfB = { id: product.id, variantId: product.variants[0].id };

  // Warm the routes so the timed assertions measure the app, not the compiler.
  for (const path of ["", "/products", "/stock", "/team"]) {
    await renderCheck(`/outlet/${A.slug}${path}`, { cookie: ownerA.cookie, ip: IP });
  }
}, 120_000);

afterAll(async () => {
  const ids = outlets.map((o) => o.id);
  // Outlet products are Restrict on their outlet, so they go first; areas,
  // stock, categories, requests and memberships cascade with the outlet.
  await prisma.product.deleteMany({ where: { ownerOutletId: { in: ids } } });
  await prisma.outlet.deleteMany({ where: { id: { in: ids } } });
  for (const a of [ownerA, staffA, ownerB, customer, admin]) if (a) await destroyActor(a);
}, 60_000);

describe("outlet pages", () => {
  test("anonymous is sent to sign in", async () => {
    const r = await renderCheck(`/outlet/${A.slug}`, { ip: IP });
    expect(r.kind === "redirect" && r.to.includes("/auth/login"), explain(r)).toBe(true);
  });

  for (const path of ["", "/products", "/products/new", "/listings", "/stock", "/delivery", "/profile", "/team", "/earnings"]) {
    test(`owner renders ${path || "/"}`, async () => {
      const r = await renderCheck(`/outlet/${A.slug}${path}`, { cookie: ownerA.cookie, ip: IP });
      expect(r.kind, explain(r)).toBe("ok");
    }, 30_000);
  }

  test("staff can count stock but not manage the team or products", async () => {
    expect((await renderCheck(`/outlet/${A.slug}/stock`, { cookie: staffA.cookie, ip: IP })).kind).toBe("ok");
    expect((await renderCheck(`/outlet/${A.slug}/team`, { cookie: staffA.cookie, ip: IP })).kind).toBe("not-found");
    expect((await renderCheck(`/outlet/${A.slug}/earnings`, { cookie: staffA.cookie, ip: IP })).kind).toBe("not-found");
    expect(
      (await renderCheck(`/outlet/${A.slug}/products/new`, { cookie: staffA.cookie, ip: IP })).kind
    ).toBe("not-found");
  }, 30_000);

  test("a customer and another outlet's owner get not-found, not the panel", async () => {
    expect((await renderCheck(`/outlet/${A.slug}`, { cookie: customer.cookie, ip: IP })).kind).toBe("not-found");
    expect((await renderCheck(`/outlet/${A.slug}`, { cookie: ownerB.cookie, ip: IP })).kind).toBe("not-found");
  }, 30_000);

  test("another outlet's product id is not found inside your own panel", async () => {
    const r = await renderCheck(`/outlet/${A.slug}/products/${productOfB.id}`, { cookie: ownerA.cookie, ip: IP });
    expect(r.kind, explain(r)).toBe("not-found");
  }, 30_000);

  test("a non-member is offered the application instead", async () => {
    expect((await renderCheck("/outlet", { cookie: customer.cookie, ip: IP })).kind).toBe("ok");
    expect((await renderCheck("/outlet/apply", { cookie: customer.cookie, ip: IP })).kind).toBe("ok");
  }, 30_000);
});

describe("outlet actions are scoped to the caller's own outlet", () => {
  test("another outlet's owner cannot touch A by naming A's slug", async () => {
    for (const [name, args] of [
      ["updateOutletProfile", [A.slug, { name: "x", prepDays: 0 }]],
      ["setOutletStock", [A.slug, platformVariantId, 5]],
      ["confirmAllStock", [A.slug]],
      ["createOutletProduct", [A.slug, { ...content("x"), variants: [] }]],
      ["setDeliveryFees", [A.slug, { fee: 0, freeAbove: null }]],
    ] as const) {
      const r = await callAction(FILE, name, [...args], { cookie: ownerB.cookie, ip: IP });
      expect(isUnauthorized(r), `${name}: ${r.error?.message ?? JSON.stringify(r.value)}`).toBe(true);
    }
  }, 60_000);

  test("a customer cannot act for any outlet", async () => {
    const r = await callAction(FILE, "confirmAllStock", [A.slug], { cookie: customer.cookie, ip: IP });
    expect(isUnauthorized(r)).toBe(true);
  }, 30_000);

  test("staff is refused what their role does not grant", async () => {
    const r = await callAction(FILE, "inviteTeamMember", [A.slug, CUSTOMER_PHONE, "OUTLET_MANAGER"], {
      cookie: staffA.cookie,
      ip: IP,
    });
    expect(isUnauthorized(r)).toBe(true);
  }, 30_000);

  test("ids from another outlet are not found even through your own slug", async () => {
    const edit = await callAction(FILE, "updateOutletProduct", [A.slug, productOfB.id, content("hijack")], {
      cookie: ownerA.cookie,
      ip: IP,
    });
    expect(edit.error?.message ?? "").toContain("not found");

    const price = await callAction(FILE, "setOutletSelling", [A.slug, productOfB.id, { channel: "BOTH", sizes: [{ variantId: productOfB.variantId, price: 1, comparePrice: null, shopPrice: null }] }], {
      cookie: ownerA.cookie,
      ip: IP,
    });
    expect(price.error?.message ?? "").toContain("not found");

    const untouched = await prisma.productVariant.findUniqueOrThrow({ where: { id: productOfB.variantId } });
    expect(Number(untouched.price)).toBe(100);
  }, 30_000);

  test("photos must come from our own bucket", async () => {
    const r = await callAction(
      FILE,
      "createOutletProduct",
      [A.slug, { ...content(testId("evil"), ["https://evil.example/pixel.png"]), variants: [{ name: "One", price: 10, stock: 1 }], commissionPercent: 15 }],
      { cookie: ownerA.cookie, ip: IP }
    );
    expect(r.error?.message ?? "").toContain("Upload photos");
  }, 30_000);
});

// Test-only numbers. WHATSAPP_TPL_INVITE is unset in test setups, so nothing is
// sent; keep WHATSAPP_ONLY_TO set if it ever is.
const testMobile = () => `+9160${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
const CUSTOMER_PHONE = testMobile();

describe("team invites need the invitee's consent", () => {
  test("inviting answers the same whether or not the number has an account", async () => {
    // The customer signs in with this number.
    await prisma.user.update({ where: { id: customer.userId }, data: { loginPhone: CUSTOMER_PHONE } });
    // Typed the way people type it: no +91, a space in the middle.
    const typed = `${CUSTOMER_PHONE.slice(3, 8)} ${CUSTOMER_PHONE.slice(8)}`;
    const known = await callAction(FILE, "inviteTeamMember", [A.slug, typed, "OUTLET_STAFF"], {
      cookie: ownerA.cookie,
      ip: IP,
    });
    const unknown = await callAction(FILE, "inviteTeamMember", [A.slug, testMobile(), "OUTLET_STAFF"], {
      cookie: ownerA.cookie,
      ip: IP,
    });
    expect(known.error, known.error?.message).toBeNull();
    expect(unknown.error, unknown.error?.message).toBeNull();
    expect(known.value).toEqual(unknown.value);
    // Nothing granted yet.
    expect(await prisma.membership.count({ where: { userId: customer.userId, outletId: A.id } })).toBe(0);
  }, 30_000);

  test("an email or a landline is not a number to invite", async () => {
    for (const bad of ["someone@pntest.invalid", "0651 223344"]) {
      const r = await callAction(FILE, "inviteTeamMember", [A.slug, bad, "OUTLET_STAFF"], { cookie: ownerA.cookie, ip: IP });
      expect(r.error, bad).not.toBeNull();
    }
  }, 30_000);

  test("only the invited number can accept, and accepting grants the role", async () => {
    const invite = await prisma.outletInvite.findFirstOrThrow({
      where: { outletId: A.id, phone: CUSTOMER_PHONE },
    });
    const stolen = await callAction(FILE, "acceptOutletInvite", [invite.id], { cookie: ownerB.cookie, ip: IP });
    expect(stolen.error?.message ?? "").toContain("not found");

    const accepted = await callAction(FILE, "acceptOutletInvite", [invite.id], { cookie: customer.cookie, ip: IP });
    expect(accepted.error, accepted.error?.message).toBeNull();
    expect(await prisma.membership.count({ where: { userId: customer.userId, outletId: A.id } })).toBe(1);
  }, 30_000);
});

describe("review loop", () => {
  test("an outlet product starts hidden and goes live only when approved", async () => {
    const created = await callAction(
      FILE,
      "createOutletProduct",
      [A.slug, { ...content(testId("bonsai")), variants: [{ name: "One", price: 499, stock: 3 }], commissionPercent: 15 }],
      { cookie: ownerA.cookie, ip: IP }
    );
    expect(created.error, created.error?.message).toBeNull();
    const id = (created.value as { id: string }).id;

    const before = await prisma.product.findUniqueOrThrow({ where: { id } });
    expect(before.status).toBe("PENDING_REVIEW");
    const hidden = await renderCheck(`/shop/${before.slug}`, { ip: IP });
    expect(hidden.kind, explain(hidden)).toBe("not-found");

    const decided = await callAction("lib/actions/approvals.ts", "reviewOutletProduct", [id, { approve: true }], {
      cookie: admin.cookie,
      ip: IP,
    });
    expect(decided.error, decided.error?.message).toBeNull();
    const live = await prisma.product.findUniqueOrThrow({ where: { id } });
    expect(live.status).toBe("PUBLISHED");
    // Approving as-is agrees the commission the outlet offered.
    expect(before.proposedCommissionPercent).toBe(15);
    expect(live.commissionPercent).toBe(15);
    expect(live.proposedCommissionPercent).toBeNull();
    expect(await prisma.productChange.count({ where: { productId: id, field: "COMMISSION" } })).toBe(1);
  }, 60_000);

  test("a rejection without a reason is refused", async () => {
    const r = await callAction("lib/actions/approvals.ts", "reviewOutletProduct", [productOfB.id, { approve: false }], {
      cookie: admin.cookie,
      ip: IP,
    });
    expect(r.error).not.toBeNull();
  }, 30_000);

  test("a partner's listing is unsellable until the platform approves it", async () => {
    const saved = await callAction(
      FILE,
      "saveListing",
      [A.slug, { variantId: platformVariantId, supplyPrice: 50, available: 4 }],
      { cookie: ownerA.cookie, ip: IP }
    );
    expect(saved.error, saved.error?.message).toBeNull();
    expect((saved.value as { listingStatus: string }).listingStatus).toBe("PENDING");

    const row = await prisma.inventory.findUniqueOrThrow({
      where: { variantId_outletId: { variantId: platformVariantId, outletId: A.id } },
    });
    // The reviewer was looking at ₹40 when it became ₹50.
    const stale = await callAction("lib/actions/approvals.ts", "reviewListing", [row.id, { approve: true, seen: "40/" }], { cookie: admin.cookie, ip: IP });
    expect(stale.error?.message ?? "").toContain("changed this while you were looking");
    const approved = await callAction("lib/actions/approvals.ts", "reviewListing", [row.id, { approve: true, seen: "50/" }], {
      cookie: admin.cookie,
      ip: IP,
    });
    expect(approved.error, approved.error?.message).toBeNull();
    expect(
      (await prisma.inventory.findUniqueOrThrow({ where: { id: row.id } })).listingStatus
    ).toBe("APPROVED");

    // Changing the price reopens review; changing only stock does not.
    await callAction(FILE, "setOutletStock", [A.slug, platformVariantId, 9], { cookie: ownerA.cookie, ip: IP });
    expect((await prisma.inventory.findUniqueOrThrow({ where: { id: row.id } })).listingStatus).toBe("APPROVED");
    await callAction(FILE, "saveListing", [A.slug, { variantId: platformVariantId, supplyPrice: 60, available: 9 }], {
      cookie: ownerA.cookie,
      ip: IP,
    });
    expect((await prisma.inventory.findUniqueOrThrow({ where: { id: row.id } })).listingStatus).toBe("PENDING");
  }, 60_000);

  test("an area request waits, then applies on approval", async () => {
    const asked = await callAction(
      FILE,
      "requestAreaChange",
      [A.slug, null, { name: "Test area", pincodes: ["825301"], etaDaysMin: 1, etaDaysMax: 2 }],
      { cookie: ownerA.cookie, ip: IP }
    );
    expect(asked.error, asked.error?.message).toBeNull();
    expect(await prisma.serviceArea.count({ where: { outletId: A.id } })).toBe(0);

    const requestId = (asked.value as { requestId: string }).requestId;
    const approved = await callAction("lib/actions/approvals.ts", "reviewChangeRequest", [requestId, { approve: true }], {
      cookie: admin.cookie,
      ip: IP,
    });
    expect(approved.error, approved.error?.message).toBeNull();
    const area = await prisma.serviceArea.findFirstOrThrow({ where: { outletId: A.id } });
    expect(area.pincodes).toEqual(["825301"]);
  }, 60_000);
});
