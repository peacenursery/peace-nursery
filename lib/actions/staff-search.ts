"use server";

import { prisma } from "@/lib/prisma";
import { daysAgo } from "@/lib/outlet-products";
import { OPEN_STATUSES } from "@/lib/rider-run";
import { shopSales, sumOf } from "@/lib/shop-sales";
import { can, requireAdmin } from "@/lib/auth-guard";
import { requireOutletMember, outletCan } from "@/lib/outlet-guard";

export type SearchHit = {
  kind: "order" | "customer" | "product" | "outlet" | "rider" | "ticket";
  id: string;
  title: string;
  subtitle: string;
  href: string;
  image?: string | null;
};

const PER_KIND = 5;
const clean = (q: unknown) => (typeof q === "string" ? q.trim().slice(0, 80) : "");
const has = (q: string) => ({ contains: q, mode: "insensitive" as const });
const rupees = (n: unknown) => `₹${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

/**
 * The staff command palette's search (Ctrl/⌘+K): one query box over orders,
 * customers, products, shops, riders and tickets. Each kind only when the
 * viewer's role may read it; nothing else is returned. Two letters minimum.
 */
export async function searchAdmin(raw: unknown): Promise<SearchHit[]> {
  await requireAdmin();
  const q = clean(raw);
  if (q.length < 2) return [];

  const [orders, users, products, outlets, tickets] = await Promise.all([
    can("order", "read"),
    can("user", "read"),
    can("product", "read"),
    can("outlet", "read"),
    can("support", "read"),
  ]);

  const [orderRows, customerRows, productRows, outletRows, riderRows, ticketRows] = await Promise.all([
    orders
      ? prisma.order.findMany({
          where: { OR: [{ orderNumber: has(q) }, { user: { name: has(q) } }] },
          orderBy: { createdAt: "desc" },
          take: PER_KIND,
          select: { id: true, orderNumber: true, total: true, status: true, user: { select: { name: true } } },
        })
      : [],
    users
      ? prisma.user.findMany({
          where: {
            memberships: { none: {} },
            OR: [{ name: has(q) }, { email: has(q) }, { loginPhone: has(q) }, { phone: has(q) }],
          },
          take: PER_KIND,
          select: { id: true, name: true, email: true, loginPhone: true, image: true },
        })
      : [],
    products
      ? prisma.product.findMany({
          where: { OR: [{ name: has(q) }, { slug: has(q) }, { variants: { some: { sku: has(q) } } }] },
          take: PER_KIND,
          select: {
            id: true,
            name: true,
            status: true,
            ownerOutlet: { select: { name: true } },
            media: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } },
          },
        })
      : [],
    outlets
      ? prisma.outlet.findMany({
          where: { OR: [{ name: has(q) }, { slug: has(q) }, { city: has(q) }, { pincode: has(q) }] },
          take: PER_KIND,
          select: { id: true, name: true, city: true, type: true, status: true },
        })
      : [],
    outlets
      ? prisma.membership.findMany({
          where: { role: { slug: "RIDER" }, user: { OR: [{ name: has(q) }, { phone: has(q) }, { loginPhone: has(q) }] } },
          take: PER_KIND,
          select: { user: { select: { id: true, name: true, image: true } }, outlet: { select: { name: true } } },
        })
      : [],
    tickets
      ? prisma.supportTicket.findMany({
          where: { OR: [{ subject: has(q) }, { user: { name: has(q) } }] },
          orderBy: { updatedAt: "desc" },
          take: PER_KIND,
          select: { id: true, subject: true, status: true, user: { select: { name: true } } },
        })
      : [],
  ]);

  return [
    ...orderRows.map((o) => ({
      kind: "order" as const,
      id: o.id,
      title: o.orderNumber,
      subtitle: `${o.user?.name ?? "Customer"} · ${rupees(o.total)} · ${o.status.replace(/_/g, " ").toLowerCase()}`,
      href: `/admin/orders/${o.id}`,
    })),
    ...customerRows.map((u) => ({
      kind: "customer" as const,
      id: u.id,
      title: u.name ?? u.email ?? u.loginPhone ?? "Customer",
      subtitle: [u.email, u.loginPhone].filter(Boolean).join(" · "),
      href: `/admin/customers/${u.id}`,
      image: u.image,
    })),
    ...productRows.map((p) => ({
      kind: "product" as const,
      id: p.id,
      title: p.name,
      subtitle: `${p.ownerOutlet ? `Sold by ${p.ownerOutlet.name}` : "Peace Nursery"} · ${p.status.replace(/_/g, " ").toLowerCase()}`,
      href: `/admin/products/${p.id}`,
      image: p.media[0]?.url ?? null,
    })),
    ...outletRows.map((o) => ({
      kind: "outlet" as const,
      id: o.id,
      title: o.name,
      subtitle: `${o.type === "OWN" ? "Own nursery" : "Partner"} · ${o.city} · ${o.status.toLowerCase()}`,
      href: `/admin/outlets/${o.id}`,
    })),
    ...riderRows.map((m) => ({
      kind: "rider" as const,
      id: m.user.id,
      title: m.user.name ?? "Delivery person",
      subtitle: `Delivery person${m.outlet ? ` · ${m.outlet.name}` : ""}`,
      href: `/admin/riders/${m.user.id}`,
      image: m.user.image,
    })),
    ...ticketRows.map((t) => ({
      kind: "ticket" as const,
      id: t.id,
      title: t.subject,
      subtitle: `${t.user?.name ?? "Customer"} · ${t.status.replace(/_/g, " ").toLowerCase()}`,
      href: `/admin/support/${t.id}`,
    })),
  ];
}

/**
 * The same palette inside one outlet's panel: its own orders and products
 * only — another shop's records are never searched.
 */
export async function searchOutlet(slug: unknown, raw: unknown): Promise<SearchHit[]> {
  if (typeof slug !== "string") return [];
  const access = await requireOutletMember(slug);
  const q = clean(raw);
  if (q.length < 2) return [];
  const outletId = access.outlet.id;
  const base = `/outlet/${access.outlet.slug}`;

  const [deliveries, products] = await Promise.all([
    outletCan(access, "outlet_order", "read")
      ? prisma.delivery.findMany({
          where: { outletId, order: { orderNumber: has(q) } },
          orderBy: { createdAt: "desc" },
          take: PER_KIND,
          select: { id: true, status: true, order: { select: { orderNumber: true } } },
        })
      : [],
    prisma.product.findMany({
      where: { ownerOutletId: outletId, OR: [{ name: has(q) }, { variants: { some: { sku: has(q) } } }] },
      take: PER_KIND,
      select: { id: true, name: true, status: true, media: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } } },
    }),
  ]);

  return [
    ...deliveries.map((d) => ({
      kind: "order" as const,
      id: d.id,
      title: d.order.orderNumber,
      subtitle: d.status.replace(/_/g, " ").toLowerCase(),
      href: `${base}/orders`,
    })),
    ...products.map((p) => ({
      kind: "product" as const,
      id: p.id,
      title: p.name,
      subtitle: p.status.replace(/_/g, " ").toLowerCase(),
      href: `${base}/products/${p.id}`,
      image: p.media[0]?.url ?? null,
    })),
  ];
}

export type Peek = {
  title: string;
  subtitle?: string;
  image?: string | null;
  facts: Array<{ label: string; value: string }>;
  href: string;
};

/**
 * The hover preview behind a linked order, customer, product, shop or delivery person in the
 * admin: a few facts so staff can tell which one it is without leaving the
 * page. Same permission per kind as the palette; null when not allowed.
 */
export async function peekAdmin(kind: unknown, id: unknown): Promise<Peek | null> {
  await requireAdmin();
  if (typeof id !== "string" || id.length > 64) return null;
  const date = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

  if (kind === "order" && (await can("order", "read"))) {
    const o = await prisma.order.findUnique({
      where: { id },
      select: {
        orderNumber: true,
        status: true,
        total: true,
        createdAt: true,
        user: { select: { name: true } },
        _count: { select: { items: true } },
        deliveries: { select: { status: true, outlet: { select: { name: true } } } },
      },
    });
    if (!o) return null;
    return {
      title: o.orderNumber,
      subtitle: `${o.user?.name ?? "Customer"} · ${date(o.createdAt)}`,
      facts: [
        { label: "Status", value: o.status.replace(/_/g, " ").toLowerCase() },
        { label: "Total", value: rupees(o.total) },
        { label: "Items", value: String(o._count.items) },
        { label: "From", value: [...new Set(o.deliveries.map((d) => d.outlet?.name).filter(Boolean))].join(", ") || "—" },
      ],
      href: `/admin/orders/${id}`,
    };
  }
  if (kind === "customer" && (await can("user", "read"))) {
    const u = await prisma.user.findUnique({
      where: { id },
      select: { name: true, email: true, loginPhone: true, image: true, createdAt: true, orders: { select: { total: true }, where: { status: { notIn: ["PENDING", "CANCELLED"] } } } },
    });
    if (!u) return null;
    return {
      title: u.name ?? u.email ?? "Customer",
      subtitle: [u.email, u.loginPhone].filter(Boolean).join(" · "),
      image: u.image,
      facts: [
        { label: "Orders", value: String(u.orders.length) },
        { label: "Spent", value: rupees(u.orders.reduce((s, o) => s + Number(o.total), 0)) },
        { label: "Joined", value: date(u.createdAt) },
      ],
      href: `/admin/customers/${id}`,
    };
  }
  if (kind === "product" && (await can("product", "read"))) {
    const p = await prisma.product.findUnique({
      where: { id },
      select: {
        name: true,
        status: true,
        ownerOutlet: { select: { name: true } },
        media: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } },
        variants: { select: { price: true, inventory: { select: { available: true } } }, where: { isActive: true } },
      },
    });
    if (!p) return null;
    const since = daysAgo(30);
    const [online, counter] = await Promise.all([
      prisma.orderItem.aggregate({ where: { cancelledAt: null, variant: { productId: id }, delivery: { status: "DELIVERED", deliveredAt: { gte: since } } }, _sum: { quantity: true } }),
      prisma.counterSaleItem.aggregate({ where: { variant: { productId: id }, sale: { voidedAt: null, createdAt: { gte: since } } }, _sum: { quantity: true } }),
    ]);
    const prices = p.variants.map((v) => Number(v.price));
    return {
      title: p.name,
      subtitle: p.ownerOutlet ? `Sold by ${p.ownerOutlet.name}` : "Peace Nursery",
      image: p.media[0]?.url ?? null,
      facts: [
        { label: "Status", value: p.status.replace(/_/g, " ").toLowerCase() },
        { label: "Price", value: prices.length ? `${prices.length > 1 ? "from " : ""}${rupees(Math.min(...prices))}` : "—" },
        { label: "Sold, 30 days", value: String((online._sum.quantity ?? 0) + (counter._sum.quantity ?? 0)) },
        { label: "Left in all shops", value: String(p.variants.reduce((n, v) => n + v.inventory.reduce((m, i) => m + i.available, 0), 0)) },
      ],
      href: `/admin/products/${id}`,
    };
  }
  if (kind === "outlet" && (await can("outlet", "read"))) {
    const o = await prisma.outlet.findUnique({
      where: { id },
      select: { name: true, city: true, type: true, status: true, _count: { select: { deliveries: { where: { status: { in: ["OFFERED", "ACCEPTED", "PREPARING", "READY", "OUT_FOR_DELIVERY"] } } } } } },
    });
    if (!o) return null;
    const [money, low, sold, balance] = await Promise.all([
      can("finance", "read"),
      prisma.inventory.count({ where: { outletId: id, available: { lte: prisma.inventory.fields.lowStockThreshold } } }),
      shopSales(id, daysAgo(30)),
      prisma.outletLedgerEntry.aggregate({ where: { outletId: id }, _sum: { amount: true } }),
    ]);
    const owed = (balance._sum.amount ?? 0) / 100;
    return {
      title: o.name,
      subtitle: `${o.type === "OWN" ? "Own nursery" : "Partner"} · ${o.city}`,
      facts: [
        { label: "Status", value: o.status.toLowerCase() },
        ...(money ? [{ label: "Sold, 30 days", value: rupees(sumOf([...sold.online, ...sold.counter])) }] : []),
        { label: "Open orders", value: String(o._count.deliveries) },
        { label: "Running low", value: String(low) },
        ...(money && o.type === "PARTNER" ? [{ label: owed < 0 ? "Owes you" : "You owe them", value: rupees(Math.abs(owed)) }] : []),
      ],
      href: `/admin/outlets/${id}`,
    };
  }
  if (kind === "rider" && (await can("outlet", "read"))) {
    const [u, done, open, cash] = await Promise.all([
      prisma.user.findUnique({ where: { id }, select: { name: true, phone: true, image: true, memberships: { select: { outlet: { select: { name: true } } } } } }),
      prisma.delivery.count({ where: { riderId: id, status: "DELIVERED", deliveredAt: { gte: daysAgo(30) } } }),
      prisma.delivery.count({ where: { riderId: id, status: { in: OPEN_STATUSES } } }),
      prisma.cashCollection.aggregate({ where: { riderId: id, mode: "CASH", depositedAt: null }, _sum: { amount: true } }),
    ]);
    if (!u) return null;
    return {
      title: u.name ?? "Delivery person",
      subtitle: [...new Set(u.memberships.flatMap((m) => m.outlet?.name ?? []))].join(", ") || "No shop now",
      image: u.image,
      facts: [
        { label: "With them now", value: String(open) },
        { label: "Delivered, 30 days", value: String(done) },
        { label: "Cash with them", value: rupees(cash._sum.amount ?? 0) },
        ...(u.phone ? [{ label: "Phone", value: u.phone }] : []),
      ],
      href: `/admin/riders/${id}`,
    };
  }
  return null;
}
