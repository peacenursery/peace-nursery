/**
 * One person, many roles: the admin Team page, the Switch panel menu, adding a
 * second way to sign in, and nobody deciding on their own partner shop.
 */

import { test, expect, beforeAll, afterAll, describe, spyOn } from "bun:test";
import { prisma } from "@/lib/prisma";
import { callAction, isUnauthorized } from "../harness/action";
import { pnFetch, fileIp } from "../harness/net";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { testEmail, testId } from "../harness/env";
import { sendSignInCode } from "@/lib/sign-in-codes";

const IP = fileIp(import.meta.url);
const TEAM = "lib/actions/team.ts";
const AUTH = "lib/actions/auth.ts";
const PHONE = "+919000000146";
const TAKEN_PHONE = "+919000000147";
for (const k of ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_OTP_TEMPLATE", "RESEND_API_KEY", "DEV_OTP_CODE"]) delete process.env[k];

let boss: Actor;
let admin: Actor;
let person: Actor;
let shop = { id: "", slug: "", name: "" };
const newcomer = testEmail("teamnew");

const as = (a: Actor) => ({ cookie: a.cookie, ip: IP });
const rolesOf = async (userId: string) =>
  (await prisma.membership.findMany({ where: { userId }, select: { role: { select: { slug: true } } } })).map((m) => m.role.slug).sort();
const membership = (userId: string, slug: string) =>
  prisma.membership.findFirstOrThrow({ where: { userId, role: { slug } }, select: { id: true } });

/** Sends a code from this process (no credentials here, so nothing leaves) and reads it off the log line. */
async function codeFor(target: { email: string } | { phone: string }) {
  const spy = spyOn(console, "info").mockImplementation(() => {});
  try {
    // Clears the 30-second gap an earlier run may have left.
    await prisma.signInCode.updateMany({ data: { createdAt: new Date(Date.now() - 60_000) } });
    await sendSignInCode(target, `team-${Math.random()}`);
    return /: (\d{6})$/.exec(String(spy.mock.calls.at(-1)?.[0]))![1];
  } finally {
    spy.mockRestore();
  }
}

beforeAll(async () => {
  [boss, admin, person] = await Promise.all([makeActor("teamboss", "SUPER_ADMIN"), makeActor("teamadmin", "ADMIN"), makeActor("teamperson")]);
  const name = testId("team-shop");
  shop = await prisma.outlet.create({
    data: {
      name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), type: "PARTNER", status: "ACTIVE",
      addressLine1: "1 Test Row", city: "Hazaribagh", state: "Jharkhand", pincode: "825301",
    },
    select: { id: true, slug: true, name: true },
  });
});

afterAll(async () => {
  for (const a of [boss, admin, person]) if (a) await destroyActor(a);
  await prisma.user.deleteMany({ where: { OR: [{ email: newcomer }, { loginPhone: { in: [PHONE, TAKEN_PHONE] } }] } });
  await prisma.withdrawalRequest.deleteMany({ where: { outletId: shop.id } });
  if (shop.id) await prisma.outlet.delete({ where: { id: shop.id } });
});

describe("giving and removing roles", () => {
  test("only a Super Admin can", async () => {
    const give = { person: person.email, role: "SUPER_ADMIN" };
    expect(isUnauthorized(await callAction(TEAM, "grantRole", [give], as(admin)))).toBe(true);
    expect(isUnauthorized(await callAction(TEAM, "removeRole", [(await membership(boss.userId, "SUPER_ADMIN")).id], as(admin)))).toBe(true);
    expect(await rolesOf(person.userId)).toEqual([]);
    const page = await pnFetch("/admin/team", { ...as(admin), redirect: "manual" });
    expect(await page.text()).not.toContain("What they can do");
  });

  test("one person gets a platform role and a shop, and sees both in Switch panel", async () => {
    for (const give of [{ role: "FINANCE_MANAGER" }, { role: "OUTLET_OWNER", outletId: shop.id }]) {
      const r = await callAction(TEAM, "grantRole", [{ person: person.email.toUpperCase(), ...give }], as(boss));
      expect(r.error).toBeNull();
    }
    expect(await rolesOf(person.userId)).toEqual(["FINANCE_MANAGER", "OUTLET_OWNER"]);
    for (const path of ["/admin", `/outlet/${shop.slug}`, "/rider"]) {
      const res = await pnFetch(path, as(person));
      expect(res.status, path).toBe(200);
      expect(await res.text(), path).toContain("Switch panel");
    }
    const account = await (await pnFetch("/account", as(person))).text();
    expect(account).toContain("Your work");
    expect(account).toContain(shop.name);
  });

  test("the same role is not given twice, and only managed roles can be given", async () => {
    const twice = await callAction(TEAM, "grantRole", [{ person: person.email, role: "FINANCE_MANAGER" }], as(boss));
    expect(twice.error?.message).toContain("already have this");
    const rider = await callAction(TEAM, "grantRole", [{ person: person.email, role: "RIDER", outletId: shop.id }], as(boss));
    expect(rider.error?.message).toContain("Choose what they can do");
    const noShop = await callAction(TEAM, "grantRole", [{ person: person.email, role: "OUTLET_OWNER" }], as(boss));
    expect(noShop.error).not.toBeNull();
  });

  test("a new email gets an account with no password", async () => {
    expect((await callAction(TEAM, "grantRole", [{ person: newcomer, role: "ANALYST" }], as(boss))).error).toBeNull();
    const user = await prisma.user.findUniqueOrThrow({ where: { email: newcomer } });
    expect(user.passwordHash).toBeNull();
    expect(user.emailVerified).toBeNull();
    expect(await rolesOf(user.id)).toEqual(["ANALYST"]);
  });

  test("a shop's last owner can't be removed; a role stops working at once", async () => {
    const last = await callAction(TEAM, "removeRole", [(await membership(person.userId, "OUTLET_OWNER")).id], as(boss));
    expect(last.error?.message).toContain("at least one owner");
    expect((await callAction(TEAM, "removeRole", [(await membership(person.userId, "FINANCE_MANAGER")).id], as(boss))).error).toBeNull();
    expect(await rolesOf(person.userId)).toEqual(["OUTLET_OWNER"]);
    const page = await pnFetch("/admin", { ...as(person), redirect: "manual" });
    expect(await page.text()).not.toContain("Dashboard");
  });

  test("the last Super Admin can't be removed", async () => {
    // Only provable where this suite's is the only one (CI's fresh database).
    if ((await prisma.membership.count({ where: { outletId: null, role: { slug: "SUPER_ADMIN" } } })) > 1) return;
    const r = await callAction(TEAM, "removeRole", [(await membership(boss.userId, "SUPER_ADMIN")).id], as(boss));
    expect(r.error?.message).toContain("at least one Super Admin");
  });
});

describe("nobody decides on their own partner shop", () => {
  let requestId = "";
  beforeAll(async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { slug: "OUTLET_OWNER" } });
    await prisma.membership.create({ data: { userId: boss.userId, roleId: role.id, outletId: shop.id } });
    requestId = (
      await prisma.withdrawalRequest.create({ data: { outletId: shop.id, amount: 50_000, payoutDetails: "test", requestedBy: person.userId } })
    ).id;
  });

  test("their own withdrawal, balance and status are refused, even for a Super Admin", async () => {
    const pay = await callAction("lib/actions/finance.ts", "payWithdrawal", [{ requestId, method: "CASH", reference: "x" }], as(boss));
    expect(pay.error?.message).toContain("your own shop");
    const adjust = await callAction("lib/actions/finance.ts", "adjustOutletBalance", [{ outletId: shop.id, amount: 100, note: "x" }], as(boss));
    expect(adjust.error?.message).toContain("your own shop");
    await prisma.outlet.update({ where: { id: shop.id }, data: { status: "APPLIED" } });
    const approve = await callAction("lib/actions/approvals.ts", "reviewOutletApplication", [shop.id, { approve: true }], as(boss));
    expect(approve.error?.message).toContain("your own shop");
    expect((await prisma.withdrawalRequest.findUniqueOrThrow({ where: { id: requestId } })).status).toBe("REQUESTED");
    expect((await prisma.outlet.findUniqueOrThrow({ where: { id: shop.id } })).status).toBe("APPLIED");
  });

  test("someone else at Peace Nursery can", async () => {
    const approve = await callAction("lib/actions/approvals.ts", "reviewOutletApplication", [shop.id, { approve: true }], as(admin));
    expect(approve.error).toBeNull();
  });
});

describe("a second way to sign in", () => {
  test("a proven mobile number is added to the same account", async () => {
    const code = await codeFor({ phone: PHONE });
    const wrong = await callAction(AUTH, "linkSignIn", ["phone", PHONE, code === "000000" ? "111111" : "000000"], as(person));
    expect(wrong.value).toMatchObject({ ok: false });
    expect((await callAction(AUTH, "linkSignIn", ["phone", PHONE, code], as(person))).value).toEqual({ ok: true });
    expect((await prisma.user.findUniqueOrThrow({ where: { loginPhone: PHONE } })).id).toBe(person.userId);
  });

  test("it can't be swapped for another, or added while signed out", async () => {
    expect((await callAction(AUTH, "sendLinkCode", ["phone", TAKEN_PHONE], as(person))).value).toMatchObject({ ok: false });
    expect(isUnauthorized(await callAction(AUTH, "linkSignIn", ["email", newcomer, "123456"], { ip: IP }))).toBe(true);
  });

  test("one that opens another account is refused, and neither account changes", async () => {
    const other = await prisma.user.create({ data: { loginPhone: TAKEN_PHONE } });
    const code = await codeFor({ phone: TAKEN_PHONE });
    const r = await callAction(AUTH, "linkSignIn", ["phone", TAKEN_PHONE, code], as(admin));
    expect((r.value as { error: string }).error).toContain("different Peace Nursery account");
    expect((await prisma.user.findUniqueOrThrow({ where: { loginPhone: TAKEN_PHONE } })).id).toBe(other.id);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: admin.userId } })).loginPhone).toBeNull();
  });
});
