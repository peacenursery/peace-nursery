/**
 * Admin saves that used to look fine and do nothing, or always fail:
 * a product with categories, a cleared field, and a rejected review.
 */
import { test, expect, beforeAll, afterAll } from "bun:test";
import { callAction } from "../harness/action";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { fileIp } from "../harness/net";
import { BASE, testId, NS } from "../harness/env";
import { prisma } from "@/lib/prisma";

const IP = fileIp(import.meta.url);
const T = 60_000;

let admin: Actor;
let productId: string;
let catA: string;
let catB: string;

beforeAll(async () => {
  admin = await makeActor("catalogueadmin", "SUPER_ADMIN");
  // The dev server only knows an action once a page using it has compiled.
  await fetch(`${BASE}/admin/products/new`, { headers: { cookie: admin.cookie } });
  [catA, catB] = (
    await Promise.all(["a", "b"].map((k) => prisma.category.create({ data: { name: `${NS}cat ${k}`, slug: testId(`71cat${k}`) }, select: { id: true } })))
  ).map((c) => c.id);
  productId = (
    await prisma.product.create({
      data: {
        name: `${NS}catalogue plant`,
        slug: testId("71plant"),
        description: "Old words",
        categories: { create: { categoryId: catA, isPrimary: true } },
      },
      select: { id: true },
    })
  ).id;
});

afterAll(async () => {
  await prisma.product.deleteMany({ where: { id: productId } });
  await prisma.category.deleteMany({ where: { id: { in: [catA, catB] } } });
  if (admin) await destroyActor(admin);
});

const save = (data: object) => callAction("lib/actions/products.ts", "updateProduct", [productId, data], { ip: IP, cookie: admin.cookie });
const categories = async () =>
  (await prisma.productCategory.findMany({ where: { productId }, orderBy: { categoryId: "asc" } })).map((c) => [c.categoryId, c.isPrimary]);

test("saving a product keeps, adds and removes its categories", async () => {
  let r = await save({ name: `${NS}renamed`, categoryIds: [catB, catA] });
  expect(r.error?.message ?? null).toBeNull();
  expect((await prisma.product.findUnique({ where: { id: productId } }))?.name).toBe(`${NS}renamed`);
  // The main category stays the main one, whatever order the ticks arrive in.
  expect(await categories()).toEqual([[catA, true], [catB, false]].sort((a, b) => (a[0] < b[0] ? -1 : 1)) as never);

  r = await save({ categoryIds: [catB] });
  expect(r.error?.message ?? null).toBeNull();
  expect(await categories()).toEqual([[catB, true]]);

  r = await save({ name: `${NS}again` });
  expect(await categories(), "a save that doesn't mention categories leaves them alone").toEqual([[catB, true]]);
}, T);

test("emptying a product's description clears it", async () => {
  const r = await save({ description: "" });
  expect(r.error?.message ?? null).toBeNull();
  expect((await prisma.product.findUnique({ where: { id: productId } }))?.description).toBeNull();
}, T);

test("a rejected review leaves the waiting list, and can still be approved", async () => {
  const review = await prisma.review.create({ data: { productId, userId: admin.userId, rating: 2, comment: `${NS}meh` } });
  const waiting = async () => {
    const r = await callAction("lib/actions/reviews.ts", "getPendingReviews", [1, 100], { ip: IP, cookie: admin.cookie });
    return ((r.value as { data: { id: string }[] }).data ?? []).some((x) => x.id === review.id);
  };
  const decide = (yes: boolean) => callAction("lib/actions/reviews.ts", "moderateReview", [review.id, yes], { ip: IP, cookie: admin.cookie });
  expect(await waiting()).toBe(true);
  await decide(false);
  expect(await waiting()).toBe(false);
  expect((await prisma.review.findUnique({ where: { id: review.id } }))?.rejectedAt).not.toBeNull();
  await decide(true);
  expect(await prisma.review.findUnique({ where: { id: review.id } })).toMatchObject({ isApproved: true, rejectedAt: null });
}, T);
