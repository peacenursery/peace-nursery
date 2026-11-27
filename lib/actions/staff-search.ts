"use server";

import { prisma } from "@/lib/prisma";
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
 * The hover preview behind a linked order, customer, product or shop in the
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
        variants: { select: { price: true }, where: { isActive: true } },
      },
    });
    if (!p) return null;
    const prices = p.variants.map((v) => Number(v.price));
    return {
      title: p.name,
      subtitle: p.ownerOutlet ? `Sold by ${p.ownerOutlet.name}` : "Peace Nursery",
      image: p.media[0]?.url ?? null,
      facts: [
        { label: "Status", value: p.status.replace(/_/g, " ").toLowerCase() },
        { label: "Price", value: prices.length ? `${prices.length > 1 ? "from " : ""}${rupees(Math.min(...prices))}` : "—" },
        { label: "Sizes", value: String(p.variants.length) },
      ],
      href: `/admin/products/${id}`,
    };
  }
  if (kind === "outlet" && (await can("outlet", "read"))) {
    const o = await prisma.outlet.findUnique({
      where: { id },
      select: { name: true, city: true, type: true, status: true, codEnabled: true, _count: { select: { memberships: true, deliveries: true } } },
    });
    if (!o) return null;
    return {
      title: o.name,
      subtitle: `${o.type === "OWN" ? "Own nursery" : "Partner"} · ${o.city}`,
      facts: [
        { label: "Status", value: o.status.toLowerCase() },
        { label: "Team", value: String(o._count.memberships) },
        { label: "Deliveries", value: o._count.deliveries.toLocaleString("en-IN") },
        { label: "Cash on delivery", value: o.codEnabled ? "on" : "off" },
      ],
      href: `/admin/outlets/${id}`,
    };
  }
  return null;
}
