"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { requirePermission } from "@/lib/auth-guard";
import { createNotification, notifyOutletTeam, notifyStaff } from "@/lib/notify";
import { rateLimit, userKey } from "@/lib/rate-limit";
import { ADMIN_ITEMS_PER_PAGE, MEDIA_FOLDERS, TICKET_STATUSES } from "@/lib/constants";
import { invalidateSupport } from "@/lib/cache/invalidate";
import { nudgeSupport } from "@/lib/realtime";
import { requireOutletMember } from "@/lib/outlet-guard";
import { idSchema, pageSlice, parseOrThrow, textSchema } from "@/lib/validation";
import { UserError } from "@/lib/user-error";

const ticketStatusSchema = z.enum(TICKET_STATUSES, {
  message: "Unknown status",
});

const ticketImagesSchema = z
  .array(
    textSchema(512, "Image").refine(
      (k) => k.startsWith(`${MEDIA_FOLDERS.SUPPORT}/`) && !k.includes(".."),
      "Upload the photos here"
    )
  )
  .max(10, "Too many images");

const createTicketSchema = z
  .object({
    subject: textSchema(200, "Subject"),
    message: textSchema(4000, "Message"),
    orderId: idSchema.optional(),
    images: ticketImagesSchema.optional(),
  })
  .strip();

/**
 * Support tickets and messages.
 *
 * ALL authorisation happens here. Realtime (lib/realtime.ts) only rings a
 * doorbell on the customer's private channel when staff act; it carries no
 * message data, so every read and write a customer or agent performs still
 * goes through these actions, scoped by session.
 */

/**
 * Where a "support replied" notification takes its reader. Customers have no
 * ticket pages: `?chat=<id>` opens the chat widget on that conversation, on
 * the order's page when the ticket is about an order.
 */
function ticketLink(t: { id: string; orderId?: string | null; outlet?: { slug: string } | null }) {
  if (t.outlet) return `/outlet/${t.outlet.slug}/support/${t.id}`;
  return t.orderId ? `/account/orders/${t.orderId}?chat=${t.id}` : `/account?chat=${t.id}`;
}

/** "Priya Sharma" → "Priya S.": enough for staff to know who, in a push. */
function shortName(name: string | null | undefined) {
  const [first, ...rest] = (name ?? "").trim().split(/\s+/);
  if (!first) return "A customer";
  const last = rest.at(-1);
  return last ? `${first} ${last[0].toUpperCase()}.` : first;
}

/**
 * A customer or an outlet wrote: the assigned agent hears, or — nobody
 * assigned — everyone who can reply. Never the writer.
 */
async function notifySupportStaff(
  ticket: { id: string; subject: string; assignedTo: string | null },
  title: string,
  body: string,
  senderId: string
) {
  const link = `/admin/support/${ticket.id}`;
  const notice = {
    type: "MESSAGE" as const,
    title,
    message: body.slice(0, 120),
    link,
    actions: [{ label: "Reply", href: link }],
  };
  if (ticket.assignedTo) {
    if (ticket.assignedTo !== senderId) await createNotification({ userId: ticket.assignedTo, ...notice });
  } else {
    await notifyStaff("support:reply", notice, senderId);
  }
}

/** Who wrote, as staff read it: the outlet's name, or the customer and their order. */
function writerTitle(t: {
  subject: string;
  outlet?: { name: string } | null;
  order?: { orderNumber: string } | null;
  user?: { name: string | null } | null;
}) {
  if (t.outlet) return `${t.outlet.name}: ${t.subject}`;
  return `${shortName(t.user?.name)} wrote about ${t.order?.orderNumber ?? t.subject}`;
}

const MESSAGE_LIMIT = 20;
const MESSAGE_WINDOW_MS = 60_000;
const MAX_BODY_LENGTH = 4000;

/** A ticket about an order may leave the subject out: it becomes "Order <number>". */
const customerTicketSchema = createTicketSchema.extend({
  subject: textSchema(200, "Subject").optional(),
});

/** Open a ticket, optionally attached to an order. */
export async function createTicket(input: {
  subject?: string;
  message: string;
  orderId?: string;
  images?: string[];
}) {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Not authenticated");
  const userId = session.user.id;

  // `input` itself can be missing: a server action is called with whatever
  // arguments the request carried, and a body of `[]` leaves it undefined.
  // Reading `.subject` off that threw a TypeError before any validation ran.
  if (input === null || typeof input !== "object") {
    throw new UserError("Subject and message are required");
  }

  const fields = parseOrThrow(customerTicketSchema, input);

  // An order can only be attached if it belongs to this customer — otherwise
  // a ticket becomes a way to probe whether an order id exists.
  let subject = fields.subject;
  if (fields.orderId) {
    const owned = await prisma.order.findFirst({
      where: { id: fields.orderId, userId },
      select: { orderNumber: true },
    });
    if (!owned) throw new UserError("Order not found");
    subject ??= `Order ${owned.orderNumber}`;
  }
  if (!subject) throw new UserError("Subject is required");

  const ticket = await prisma.supportTicket.create({
    data: {
      userId,
      orderId: fields.orderId,
      subject,
      status: "OPEN",
      messages: {
        create: {
          senderId: userId,
          isStaff: false,
          body: fields.message,
          images: fields.images ?? [],
          readByUser: true,
        },
      },
    },
    include: { messages: true, order: { select: { orderNumber: true } }, user: { select: { name: true } } },
  });

  await notifySupportStaff(ticket, writerTitle(ticket), fields.message, userId);
  invalidateSupport(ticket.id);
  return ticket;
}

/** The signed-in customer's own tickets. */
export async function getMyTickets() {
  const session = await auth();
  if (!session?.user?.id) return [];

  return prisma.supportTicket.findMany({
    // Outlet conversations live in the outlet panel, not the shopper's widget.
    where: { userId: session.user.id, outletId: null },
    include: {
      messages: { orderBy: { createdAt: "asc" } },
      order: { select: { orderNumber: true } },
    },
    orderBy: { updatedAt: "desc" },
  });
}

/**
 * One ticket with its messages. Scoped in the WHERE clause: a customer asking
 * for someone else's ticket gets null, not a permission error that would
 * confirm the id exists. Staff may read any ticket.
 */
export async function getTicket(ticketId: string) {
  const session = await auth();
  if (!session?.user?.id) return null;

  // A capability probe, not a gate: it decides whether this reader may see
  // anyone's ticket or only their own. Narrowed from "is staff" to "may read
  // support" so a CATALOGUE_MANAGER cannot open a stranger's conversation.
  let isStaff = false;
  try {
    await requirePermission("support", "read");
    isStaff = true;
  } catch {
    isStaff = false;
  }

  const ticket = await prisma.supportTicket.findFirst({
    where: isStaff ? { id: ticketId } : { id: ticketId, userId: session.user.id, outletId: null },
    include: {
      messages: { orderBy: { createdAt: "asc" } },
      user: { select: { name: true, email: true } },
      order: { select: { orderNumber: true } },
      outlet: { select: { name: true, slug: true } },
    },
  });
  if (!ticket) return null;

  // Mark the other side's messages read for whoever is looking.
  await prisma.supportMessage.updateMany({
    where: isStaff
      ? { ticketId, isStaff: false, readByStaff: false }
      : { ticketId, isStaff: true, readByUser: false },
    data: isStaff ? { readByStaff: true } : { readByUser: true },
  });

  return ticket;
}

/** Post a message. Works for both sides; `isStaff` is derived, never trusted. */
export async function sendTicketMessage(input: {
  ticketId: string;
  body: string;
  images?: string[];
}) {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Not authenticated");
  const senderId = session.user.id;

  // Same reasoning as createTicket: `input.body` is whatever JSON arrived.
  const body = parseOrThrow(textSchema(MAX_BODY_LENGTH, "Message"), input.body);
  const ticketId = parseOrThrow(idSchema, input.ticketId);
  const images = input.images === undefined ? [] : parseOrThrow(ticketImagesSchema, input.images);

  if (!rateLimit(`support:${userKey(senderId)}`, MESSAGE_LIMIT, MESSAGE_WINDOW_MS)) {
    throw new UserError("Too many messages — please slow down");
  }

  let isStaff = false;
  try {
    await requirePermission("support", "reply");
    isStaff = true;
  } catch {
    isStaff = false;
  }

  // A customer may only post into their own ticket, an outlet member into
  // their outlet's; staff into any.
  const ticket = await prisma.supportTicket.findFirst({
    where: isStaff
      ? { id: ticketId }
      : {
          id: ticketId,
          OR: [
            { userId: senderId, outletId: null },
            { outlet: { memberships: { some: { userId: senderId, role: { scope: "OUTLET", slug: { not: "RIDER" } } } } } },
          ],
        },
    include: {
      outlet: { select: { id: true, slug: true, name: true } },
      order: { select: { orderNumber: true } },
      user: { select: { name: true } },
    },
  });
  if (!ticket) throw new UserError("Conversation not found");
  if (ticket.status === "CLOSED") throw new UserError("This conversation is closed");

  const message = await prisma.supportMessage.create({
    data: {
      ticketId: ticket.id,
      senderId,
      isStaff,
      body,
      images,
      readByUser: !isStaff,
      readByStaff: isStaff,
    },
  });

  // A reply from either side moves the ticket on: staff replying puts the ball
  // in the customer's court, a customer replying pulls it back to the queue.
  await prisma.supportTicket.update({
    where: { id: ticket.id },
    data: {
      status: isStaff
        ? "WAITING_CUSTOMER"
        : ticket.status === "WAITING_CUSTOMER"
          ? "IN_PROGRESS"
          : ticket.status,
      updatedAt: new Date(),
    },
  });

  if (isStaff && ticket.outlet) {
    // The ticket is the outlet's, so its whole team (riders aside) hears.
    const link = ticketLink(ticket);
    await notifyOutletTeam(
      ticket.outlet.id,
      "outlet_dashboard:read",
      {
        type: "MESSAGE",
        title: "Peace Nursery replied",
        message: `${ticket.subject}: ${body}`.slice(0, 120),
        link,
        actions: [{ label: "Reply", href: link }],
      },
      senderId
    );
    await nudgeSupport(ticket.userId);
  } else if (isStaff) {
    await createNotification({
      userId: ticket.userId,
      type: "SYSTEM",
      title: "Support replied to your message",
      message: body.slice(0, 120),
      link: ticketLink(ticket),
    });
    await nudgeSupport(ticket.userId);
  } else {
    await notifySupportStaff(ticket, writerTitle(ticket), body, senderId);
  }

  invalidateSupport(ticket.id);
  return message;
}

/** Unread count for the customer's own tickets — drives the chat badge. */
export async function getUnreadSupportCount(): Promise<number> {
  const session = await auth();
  if (!session?.user?.id) return 0;

  return prisma.supportMessage.count({
    where: {
      isStaff: true,
      readByUser: false,
      ticket: { userId: session.user.id, outletId: null },
    },
  });
}

// ─── Admin ───────────────────────────────────

/**
 * One page of the support queue, most recently active first. No status: every
 * ticket that isn't closed. `search` matches the subject, customer, order
 * number or outlet.
 */
/** The queue's sort, from a fixed list: anything else is newest activity first. */
function queueOrder(sort?: { key: string; dir: string }) {
  const dir = sort?.dir === "asc" ? "asc" : "desc";
  switch (sort?.key) {
    case "subject":
      return { subject: dir } as const;
    case "status":
      return { status: dir } as const;
    case "created":
      return { createdAt: dir } as const;
    default:
      return { updatedAt: dir } as const;
  }
}

export async function getSupportQueue(
  status?: string,
  opts: { search?: unknown; page?: unknown; mine?: unknown; unassigned?: unknown; sort?: { key: string; dir: string } } = {}
) {
  const session = await requirePermission("support", "read");
  const at = pageSlice(opts.page, ADMIN_ITEMS_PER_PAGE);
  const q = typeof opts.search === "string" ? opts.search.trim().slice(0, 100) : "";
  const has = { contains: q, mode: "insensitive" as const };
  const where = {
    ...(typeof status === "string" && status ? { status } : { status: { not: "CLOSED" } }),
    // "Mine": what's assigned to whoever is looking; "Unassigned": nobody's yet.
    ...(opts.mine === true ? { assignedTo: session.user!.id! } : opts.unassigned === true ? { assignedTo: null } : {}),
    ...(q && {
      OR: [
        { subject: has },
        { user: { name: has } },
        { user: { email: has } },
        { order: { orderNumber: has } },
        { outlet: { name: has } },
      ],
    }),
  };

  const [rows, total] = await Promise.all([prisma.supportTicket.findMany({
    where,
    include: {
      user: { select: { name: true, email: true } },
      order: { select: { orderNumber: true } },
      outlet: { select: { name: true } },
      _count: { select: { messages: true } },
      messages: {
        where: { isStaff: false, readByStaff: false },
        select: { id: true },
      },
    },
    orderBy: [queueOrder(opts.sort), { id: "desc" }],
    skip: at.skip,
    take: at.take,
  }), prisma.supportTicket.count({ where })]);
  return { rows, total, page: at.page, totalPages: at.pages(total) };
}

export async function updateTicketStatus(ticketId: string, status: string) {
  await requirePermission("support", "reply");
  const id = parseOrThrow(idSchema, ticketId);
  const nextStatus = parseOrThrow(ticketStatusSchema, status);

  const ticket = await prisma.supportTicket.update({
    where: { id },
    data: {
      status: nextStatus,
      closedAt: nextStatus === "CLOSED" ? new Date() : null,
    },
    include: { outlet: { select: { slug: true } } },
  });

  await createNotification({
    userId: ticket.userId,
    type: "SYSTEM",
    title: `Your support request is ${nextStatus.replace(/_/g, " ").toLowerCase()}`,
    message: ticket.subject,
    link: ticketLink(ticket),
  });
  await nudgeSupport(ticket.userId);

  invalidateSupport(id);
  return ticket;
}

/**
 * Everyone who could be handed a ticket: any user holding a platform
 * membership. Same definition of "staff" as `isAdminUser`, so the picker
 * cannot offer someone the guard would then reject.
 */
export async function getAssignableStaff() {
  await requirePermission("support", "read");

  const users = await prisma.user.findMany({
    where: { memberships: { some: { outletId: null, role: { scope: "PLATFORM" } } } },
    select: {
      id: true,
      name: true,
      email: true,
      memberships: {
        where: { outletId: null },
        select: { role: { select: { name: true } } },
      },
    },
    orderBy: { name: "asc" },
  });

  return users.map((u) => ({
    id: u.id,
    name: u.name ?? u.email ?? "Unnamed",
    roles: u.memberships.map((r) => r.role.name),
  }));
}

export async function assignTicket(ticketId: string, adminUserId: string | null) {
  await requirePermission("support", "reply");
  const id = parseOrThrow(idSchema, ticketId);
  const assignee =
    adminUserId === null || adminUserId === undefined
      ? null
      : parseOrThrow(idSchema, adminUserId);

  const ticket = await prisma.supportTicket.update({
    where: { id },
    data: {
      assignedTo: assignee,
      status: assignee ? "ASSIGNED" : "OPEN",
    },
  });

  invalidateSupport(id);
  return ticket;
}

// ─── Outlet ↔ Peace Nursery ──────────────────
//
// An outlet's team writes to the platform through the same queue. The
// ticket belongs to the outlet, so any member (riders aside) can read and
// answer it; staff see it in /admin/support tagged with the outlet's name.

export async function createOutletTicket(slug: string, input: { subject: string; message: string }) {
  const access = await requireOutletMember(slug);
  const fields = parseOrThrow(createTicketSchema.pick({ subject: true, message: true }), input);
  const ticket = await prisma.supportTicket.create({
    data: {
      userId: access.userId,
      outletId: access.outlet.id,
      subject: fields.subject,
      status: "OPEN",
      messages: { create: { senderId: access.userId, body: fields.message, images: [], readByUser: true } },
    },
  });
  await notifySupportStaff(ticket, writerTitle({ ...ticket, outlet: access.outlet }), fields.message, access.userId);
  invalidateSupport(ticket.id);
  return ticket.id;
}

/** `paging` loads one page (skip/take); without it, every ticket. */
export async function getOutletTickets(slug: string, paging?: { skip: number; take: number }) {
  const access = await requireOutletMember(slug);
  return prisma.supportTicket.findMany({
    where: { outletId: access.outlet.id },
    include: {
      user: { select: { name: true } },
      messages: { where: { isStaff: true, readByUser: false }, select: { id: true } },
      _count: { select: { messages: true } },
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    // A server action: paging comes from the client, so it's clamped.
    ...(paging && {
      skip: Math.max(0, Math.trunc(Number(paging.skip)) || 0),
      take: Math.min(100, Math.max(1, Math.trunc(Number(paging.take)) || 1)),
    }),
  });
}

export async function getOutletTicket(slug: string, ticketId: string) {
  const access = await requireOutletMember(slug);
  const id = parseOrThrow(idSchema, ticketId);
  const ticket = await prisma.supportTicket.findFirst({
    where: { id, outletId: access.outlet.id },
    include: { messages: { orderBy: { createdAt: "asc" } }, user: { select: { name: true } } },
  });
  if (!ticket) return null;
  await prisma.supportMessage.updateMany({
    where: { ticketId: id, isStaff: true, readByUser: false },
    data: { readByUser: true },
  });
  return ticket;
}
