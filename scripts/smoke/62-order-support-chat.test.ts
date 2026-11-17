/**
 * Per-order support chat (lib/actions/support.ts, components/customer/chat-widget.tsx):
 *
 * - a ticket about an order may leave out the subject; it becomes "Order <number>"
 * - a general ticket still needs one
 * - nobody can attach someone else's order
 * - a staff reply notifies the customer with a link that opens the chat on
 *   that conversation (the order page for an order ticket), not the old
 *   /account/support page that never existed
 */

import { test, expect, beforeAll, afterAll } from "bun:test";
import { fileIp } from "../harness/net";
import { callAction } from "../harness/action";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { testId } from "../harness/env";
import { prisma } from "@/lib/prisma";

const IP = fileIp(import.meta.url);
const SUPPORT = "lib/actions/support.ts";
const ACCOUNT_HOME = "/account";

let owner: Actor;
let stranger: Actor;
let agent: Actor;
let orderId: string;
let orderNumber: string;

beforeAll(async () => {
  [owner, stranger, agent] = await Promise.all([
    makeActor("chat-owner"),
    makeActor("chat-stranger"),
    makeActor("chat-agent", "CUSTOMER_SUPPORT"),
  ]);
  orderNumber = testId("ord");
  const order = await prisma.order.create({
    data: { orderNumber, userId: owner.userId, subtotal: 499, total: 499 },
    select: { id: true },
  });
  orderId = order.id;
}, 60_000);

afterAll(async () => {
  await prisma.supportTicket.deleteMany({ where: { userId: { in: [owner.userId, stranger.userId] } } });
  await prisma.notification.deleteMany({ where: { userId: owner.userId } });
  await prisma.order.deleteMany({ where: { id: orderId } });
  await Promise.all([owner, stranger, agent].map((a) => destroyActor(a)));
});

test("an order ticket without a subject is titled after the order", async () => {
  const r = await callAction(SUPPORT, "createTicket", [{ message: "My plant arrived broken", orderId }], {
    ip: IP,
    cookie: owner.cookie,
    postTo: ACCOUNT_HOME,
  });
  expect(r.error).toBeNull();
  const ticket = await prisma.supportTicket.findFirst({ where: { userId: owner.userId, orderId } });
  expect(ticket?.subject).toBe(`Order ${orderNumber}`);
});

test("a general ticket still needs a subject", async () => {
  const r = await callAction(SUPPORT, "createTicket", [{ message: "Hello" }], {
    ip: IP,
    cookie: owner.cookie,
    postTo: ACCOUNT_HOME,
  });
  expect(r.error?.message ?? "").toContain("Subject is required");
});

test("someone else's order can't be attached", async () => {
  const r = await callAction(SUPPORT, "createTicket", [{ message: "probe", orderId }], {
    ip: IP,
    cookie: stranger.cookie,
    postTo: ACCOUNT_HOME,
  });
  expect(r.error?.message ?? "").toContain("Order not found");
  expect(await prisma.supportTicket.count({ where: { userId: stranger.userId } })).toBe(0);
});

test("a staff reply links the customer back into the chat", async () => {
  const orderTicket = await prisma.supportTicket.findFirstOrThrow({ where: { userId: owner.userId, orderId } });
  const general = await prisma.supportTicket.create({
    data: { userId: owner.userId, subject: testId("general"), messages: { create: { senderId: owner.userId, body: "hi", readByUser: true } } },
  });

  for (const ticket of [orderTicket, general]) {
    const r = await callAction(SUPPORT, "sendTicketMessage", [{ ticketId: ticket.id, body: "We're on it" }], {
      ip: IP,
      cookie: agent.cookie,
      postTo: "/admin/support",
    });
    expect(r.error).toBeNull();
  }

  const links = (await prisma.notification.findMany({ where: { userId: owner.userId }, select: { link: true } })).map((n) => n.link);
  expect(links).toContain(`/account/orders/${orderId}?chat=${orderTicket.id}`);
  expect(links).toContain(`/account?chat=${general.id}`);
  expect(links.some((l) => l?.startsWith("/account/support"))).toBe(false);
});
