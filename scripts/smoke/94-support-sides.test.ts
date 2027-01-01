/**
 * Support from every side (lib/actions/support.ts): one person can be Peace
 * Nursery staff, a shop owner, a delivery person and a customer at once.
 *
 * - `side: "asker"` takes staff powers away, and never gives any
 * - a delivery person's question stays out of the same person's customer chat
 * - nobody can ask about, read or sort a conversation that isn't theirs
 * - replying to a sorted conversation opens it again
 */

import { test, expect, beforeAll, afterAll } from "bun:test";
import { prisma } from "@/lib/prisma";
import { fileIp } from "../harness/net";
import { callAction, isUnauthorized } from "../harness/action";
import { makeActor, destroyActor, type Actor } from "../harness/session";

const IP = fileIp(import.meta.url);
const SUPPORT = "lib/actions/support.ts";
const as = (a: Actor) => ({ cookie: a.cookie, ip: IP });
const ok = (r: { error: unknown; raw: string }) => expect(r.error, r.raw.slice(0, 300)).toBeNull();
const errorOf = (r: { error: { message?: string } | null }) => r.error?.message ?? "";

let both: Actor; // support staff who also delivers
let agent: Actor;
let customer: Actor;
let stranger: Actor;
let riderTicket = "";
let ticket = "";

beforeAll(async () => {
  [both, agent, customer, stranger] = await Promise.all([
    makeActor("sides-both", "CUSTOMER_SUPPORT"),
    makeActor("sides-agent", "CUSTOMER_SUPPORT"),
    makeActor("sides-customer"),
    makeActor("sides-stranger"),
  ]);
  const [outlet, role] = await Promise.all([
    prisma.outlet.findFirstOrThrow({ select: { id: true } }),
    prisma.role.findUniqueOrThrow({ where: { slug: "RIDER" }, select: { id: true } }),
  ]);
  await prisma.membership.create({ data: { userId: both.userId, roleId: role.id, outletId: outlet.id } });
}, 60_000);

afterAll(async () => {
  const actors = [both, agent, customer, stranger].filter(Boolean);
  const ids = actors.map((a) => a.userId);
  const mine = await prisma.supportTicket.findMany({ where: { userId: { in: ids } }, select: { id: true } });
  // Every agent was told about these, the real ones in this database too.
  await prisma.notification.deleteMany({ where: { OR: mine.map((t) => ({ link: { contains: t.id } })) } });
  await prisma.supportTicket.deleteMany({ where: { userId: { in: ids } } });
  await Promise.all(actors.map((a) => destroyActor(a)));
});

test("a delivery person asks for help, and it isn't mixed with what they ask as a customer", async () => {
  const r = await callAction(SUPPORT, "createRiderTicket", [{ subject: "Wrong address", message: "No such house." }], as(both));
  ok(r);
  riderTicket = r.value as string;
  const mine = await callAction(SUPPORT, "getMyTickets", [], as(both));
  ok(mine);
  expect((mine.value as Array<{ id: string }>).map((t) => t.id)).not.toContain(riderTicket);
  const queue = await callAction(SUPPORT, "getSupportQueue", ["$undefined", { from: "rider", view: "reply" }], as(agent));
  ok(queue);
  expect((queue.value as { rows: Array<{ id: string }> }).rows.map((t) => t.id)).toContain(riderTicket);
});

test("only delivery people can, and only about their own deliveries", async () => {
  const input = { subject: "x", message: "y" };
  expect(isUnauthorized(await callAction(SUPPORT, "createRiderTicket", [input], as(customer)))).toBe(true);
  const other = await prisma.delivery.findFirst({ select: { id: true } });
  const deliveryId = other?.id ?? crypto.randomUUID();
  expect(errorOf(await callAction(SUPPORT, "createRiderTicket", [{ ...input, deliveryId }], as(both)))).toContain("not found");
});

test("staff writing from the delivery app write as themselves, not as Peace Nursery", async () => {
  ok(await callAction(SUPPORT, "sendTicketMessage", [{ ticketId: riderTicket, body: "Anyone there?", side: "asker" }], as(both)));
  const last = await prisma.supportMessage.findFirstOrThrow({ where: { ticketId: riderTicket }, orderBy: { createdAt: "desc" } });
  expect(last.isStaff).toBe(false);
});

test("from the asker's side, staff can't read or write in someone else's conversation", async () => {
  const r = await callAction(SUPPORT, "createTicket", [{ subject: "My delivery", message: "Where is it?" }], as(customer));
  ok(r);
  ticket = (await prisma.supportTicket.findFirstOrThrow({ where: { userId: customer.userId } })).id;
  const read = await callAction(SUPPORT, "getTicket", [ticket, "asker"], as(both));
  ok(read);
  expect(read.value).toBeNull();
  expect(errorOf(await callAction(SUPPORT, "sendTicketMessage", [{ ticketId: ticket, body: "hi", side: "asker" }], as(both)))).toContain("not found");
  const staffRead = await callAction(SUPPORT, "getTicket", [ticket], as(both));
  ok(staffRead);
  expect(staffRead.value).not.toBeNull();
});

test("the person who asked can mark it sorted, nobody else can, and a reply opens it again", async () => {
  const status = async () => (await prisma.supportTicket.findUniqueOrThrow({ where: { id: ticket } })).status;
  ok(await callAction(SUPPORT, "sendTicketMessage", [{ ticketId: ticket, body: "On its way." }], as(agent)));
  expect(await status()).toBe("WAITING_CUSTOMER");
  expect(errorOf(await callAction(SUPPORT, "markMyTicketSorted", [ticket], as(stranger)))).toContain("not found");
  expect(await status()).toBe("WAITING_CUSTOMER");
  ok(await callAction(SUPPORT, "markMyTicketSorted", [ticket], as(customer)));
  expect(await status()).toBe("RESOLVED");
  ok(await callAction(SUPPORT, "sendTicketMessage", [{ ticketId: ticket, body: "It never came.", side: "asker" }], as(customer)));
  expect(await status()).toBe("IN_PROGRESS");
});
