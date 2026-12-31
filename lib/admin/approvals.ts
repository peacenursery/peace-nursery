import "server-only";
import { prisma } from "@/lib/prisma";
import { formatINR, toPaise } from "@/lib/commerce/money";
import { describeProductTerms } from "@/lib/commission";
import { listingMargins } from "@/lib/viability";
import { MIN_CONTRIBUTION_MARGIN_RUPEES, SELL_CHANNEL_LABELS } from "@/lib/constants";

/** Which action decides it (components/admin/approval-queue.tsx). */
export type ApprovalKind = "application" | "product" | "listing" | "request" | "coupon";

export type ApprovalItem = {
  key: string;
  kind: ApprovalKind;
  id: string;
  /** What kind of thing it is, in words: "New product", "Delivery area". */
  type: string;
  title: string;
  shop: { id: string; name: string };
  at: Date;
  image: string | null;
  photos: string[];
  facts: Array<[string, string]>;
  /** What it is now, and what they want it to be. */
  changes: Array<{ label: string; from: string; to: string }>;
  /** Things the reviewer would otherwise work out by hand. */
  checks: Array<{ ok: boolean; text: string }>;
  /** The shop's commission offer; undefined when commission isn't part of it. */
  offeredCommission?: number | null;
  /** What was on screen when they decided. Refused if the shop has changed it since. */
  seen?: string;
  /** What saying yes does. */
  approveLabel: string;
  outcome: string;
  href: string | null;
  canDecide: boolean;
};

/** Oldest first; the page shows this many and the rest move up as they're decided. */
const SHOWN = 50;

/** The terms a listing is approved on. */
export const listingSeen = (l: { supplyPrice: unknown; actualHeightCm: number | null }) => `${Number(l.supplyPrice ?? 0)}/${l.actualHeightCm ?? ""}`;

const rupees = (v: unknown) => formatINR(toPaise(Number(v ?? 0)));
const days = (min: number, max: number) => (min === max ? `${min} days` : `${min} to ${max} days`);
const orNone = (v: string | null | undefined) => v?.trim() || "None";

type Area = { name: string; pincodes: string[]; radiusKm?: number | null; etaDaysMin: number; etaDaysMax: number };
type Edit = {
  name: string;
  shortDescription?: string | null;
  description?: string | null;
  careGuide?: string | null;
  platformCategoryId?: string;
  deliveryRestriction?: string;
  images?: string[];
};

/**
 * Everything shops have sent in that waits on a yes or no, as one list,
 * oldest first — limited to what this person may decide. `kind` narrows the
 * list; the counts always cover everything.
 */
export async function approvalQueue(
  may: { publish: boolean; outlet: boolean; suspend: boolean },
  kind?: ApprovalKind
): Promise<{ items: ApprovalItem[]; counts: Record<ApprovalKind, number> }> {
  const where = {
    application: { status: "APPLIED" },
    product: { kind: "OUTLET", status: "PENDING_REVIEW" },
    listing: { listingStatus: "PENDING" },
    request: {
      status: "PENDING",
      kind: { in: [...(may.outlet ? ["SERVICE_AREA"] : []), ...(may.publish ? ["OUTLET_PRODUCT_EDIT", "COMMISSION"] : [])] },
    },
    coupon: { type: "COUPON_RULE", status: "PENDING_APPROVAL", ownerOutletId: { not: null } },
  };
  const want = (k: ApprovalKind, allowed: boolean) => allowed && (!kind || kind === k);
  const none = Promise.resolve([] as never[]);
  const image = { take: 1, orderBy: { sortOrder: "asc" as const }, select: { url: true } };

  const [apps, products, listings, requests, coupons, nApps, nProducts, nListings, nRequests, nCoupons] = await Promise.all([
    want("application", may.outlet)
      ? prisma.outlet.findMany({ where: where.application, orderBy: { createdAt: "asc" }, take: SHOWN })
      : none,
    want("product", may.publish)
      ? prisma.product.findMany({
          where: where.product,
          include: {
            ownerOutlet: { select: { id: true, name: true } },
            variants: { select: { name: true, price: true, shopPrice: true }, orderBy: { sortOrder: "asc" } },
            media: { orderBy: { sortOrder: "asc" }, select: { url: true } },
            categories: { where: { category: { ownerOutletId: null } }, select: { category: { select: { name: true } } } },
          },
          orderBy: { updatedAt: "asc" },
          take: SHOWN,
        })
      : none,
    want("listing", may.publish)
      ? prisma.inventory.findMany({
          where: where.listing,
          include: {
            outlet: { select: { id: true, name: true } },
            variant: { select: { id: true, name: true, price: true, heightMinCm: true, heightMaxCm: true, product: { select: { id: true, name: true, media: image } } } },
          },
          orderBy: { updatedAt: "asc" },
          take: SHOWN,
        })
      : none,
    want("request", true)
      ? prisma.changeRequest.findMany({
          where: where.request,
          include: { outlet: { select: { id: true, name: true } } },
          orderBy: { createdAt: "asc" },
          take: SHOWN,
        })
      : none,
    want("coupon", may.outlet)
      ? prisma.commerceRule.findMany({
          where: where.coupon,
          select: {
            id: true,
            createdAt: true,
            actions: true,
            conditions: true,
            maximumDiscount: true,
            couponCode: { select: { code: true } },
            ownerOutlet: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: "asc" },
          take: SHOWN,
        })
      : none,
    may.outlet ? prisma.outlet.count({ where: where.application }) : 0,
    may.publish ? prisma.product.count({ where: where.product }) : 0,
    may.publish ? prisma.inventory.count({ where: where.listing }) : 0,
    prisma.changeRequest.count({ where: where.request }),
    may.outlet ? prisma.commerceRule.count({ where: where.coupon }) : 0,
  ]);

  // What the requests point at, as it is today: the "now" side of each change.
  const targets = requests.map((r) => r.targetId).filter((v): v is string => !!v);
  const edits = requests.filter((r) => r.kind === "OUTLET_PRODUCT_EDIT").map((r) => r.payload as unknown as Edit);
  const [current, areas, categories, margins] = await Promise.all([
    prisma.product.findMany({
      where: { id: { in: targets } },
      include: {
        media: { orderBy: { sortOrder: "asc" }, select: { url: true } },
        categories: { where: { category: { ownerOutletId: null } }, select: { categoryId: true, category: { select: { name: true } } } },
      },
    }),
    prisma.serviceArea.findMany({ where: { id: { in: targets } } }),
    prisma.category.findMany({
      where: { id: { in: edits.map((e) => e.platformCategoryId).filter((v): v is string => !!v) } },
      select: { id: true, name: true },
    }),
    Promise.all(listings.map((l) => listingMargins(l.variant.id, Number(l.supplyPrice ?? 0)))),
  ]);
  const product = new Map(current.map((p) => [p.id, p]));
  const area = new Map(areas.map((a) => [a.id, a]));
  const category = new Map(categories.map((c) => [c.id, c.name]));

  const items: ApprovalItem[] = [];
  const blank = { image: null, photos: [], facts: [], changes: [], checks: [], href: null, canDecide: true };

  for (const o of apps) {
    items.push({
      ...blank,
      key: `application-${o.id}`,
      kind: "application",
      id: o.id,
      type: "New shop",
      title: o.name,
      shop: { id: o.id, name: o.name },
      at: o.createdAt,
      facts: [
        ["Address", `${o.addressLine1}${o.addressLine2 ? `, ${o.addressLine2}` : ""}, ${o.city} ${o.pincode}`],
        ["Phone", orNone(o.phone)],
        ["Email", orNone(o.email)],
        ["Legal name", orNone(o.legalName)],
        ["GSTIN", orNone(o.gstin)],
        ["Open", `${o.openHour}:00 to ${o.closeHour}:00`],
      ],
      approveLabel: "Approve the shop",
      outcome: "The shop goes live and can start getting orders. Visit it and check its plants and papers first.",
      href: `/admin/outlets/${o.id}`,
      canDecide: may.suspend,
    });
  }

  for (const p of products) {
    if (!p.ownerOutlet) continue;
    const offered = p.proposedCommissionPercent ?? p.commissionPercent;
    items.push({
      ...blank,
      key: `product-${p.id}`,
      kind: "product",
      id: p.id,
      type: "New product",
      seen: p.updatedAt.toISOString(),
      title: p.name,
      shop: p.ownerOutlet,
      at: p.updatedAt,
      image: p.media[0]?.url ?? null,
      photos: p.media.map((m) => m.url),
      facts: [
        ["Where it's sold", SELL_CHANNEL_LABELS[p.sellChannel] ?? p.sellChannel],
        ["Price", p.variants.map((v) => `${v.name} ${rupees(v.price)}${v.shopPrice && Number(v.shopPrice) !== Number(v.price) ? ` (${rupees(v.shopPrice)} in the shop)` : ""}`).join(", ") || "None"],
        ["Category", p.categories.map((c) => c.category.name).join(", ") || "None"],
        ["Short text", orNone(p.shortDescription)],
        ["Description", orNone(p.description)],
        ["Commission offered", offered == null ? "None" : `${Number(offered)}%`],
      ],
      checks: p.media.length === 0 ? [{ ok: false, text: "No photo" }] : [],
      offeredCommission: offered == null ? null : Number(offered),
      approveLabel: "Approve and publish",
      outcome: p.sellChannel === "SHOP" ? "Customers can buy it in the shop straight away." : "Customers can buy it straight away.",
      href: `/admin/products/${p.id}`,
    });
  }

  listings.forEach((l, i) => {
    const v = l.variant;
    const banded = v.heightMinCm !== null && v.heightMaxCm !== null;
    const fits = banded && l.actualHeightCm !== null && l.actualHeightCm >= v.heightMinCm! && l.actualHeightCm <= v.heightMaxCm!;
    items.push({
      ...blank,
      key: `listing-${l.id}`,
      kind: "listing",
      id: l.id,
      type: "Supply price",
      seen: listingSeen(l),
      title: `${v.product.name}, ${v.name}`,
      shop: l.outlet,
      at: l.updatedAt,
      image: v.product.media[0]?.url ?? null,
      photos: l.listingPhotos,
      facts: [
        ["They supply it at", rupees(l.supplyPrice)],
        ["We sell it at", rupees(v.price)],
        ["In stock", `${l.available}`],
      ],
      checks: [
        ...(banded
          ? [{ ok: fits, text: `Their plant is ${l.actualHeightCm ?? "an unknown height"}${l.actualHeightCm === null ? "" : " cm"}; this size is ${v.heightMinCm} to ${v.heightMaxCm} cm` }]
          : []),
        ...margins[i].map((m) => ({ ok: m.viable, text: `${m.market}: we keep ₹${m.margin} of ₹${m.price} (at least ₹${MIN_CONTRIBUTION_MARGIN_RUPEES} needed)` })),
      ],
      approveLabel: "Approve the price",
      outcome: "Orders for it can go to this shop.",
      href: `/admin/products/${v.product.id}`,
    });
  });

  for (const r of requests) {
    const base = { ...blank, key: `request-${r.id}`, kind: "request" as const, id: r.id, shop: r.outlet, at: r.createdAt };
    if (r.kind === "SERVICE_AREA") {
      const a = r.payload as unknown as Area;
      const now = r.targetId ? area.get(r.targetId) : undefined;
      const rows: Array<[string, string | undefined, string]> = [
        ["Name", now?.name, a.name],
        ["Pincodes", now && (now.pincodes.join(", ") || "None"), a.pincodes.join(", ") || "None"],
        ["Distance", now && (now.radiusKm ? `${now.radiusKm} km` : "Pincodes only"), a.radiusKm ? `${a.radiusKm} km` : "Pincodes only"],
        ["Delivers in", now && days(now.etaDaysMin, now.etaDaysMax), days(a.etaDaysMin, a.etaDaysMax)],
      ];
      items.push({
        ...base,
        type: now ? "Delivery area change" : "New delivery area",
        title: a.name,
        facts: now ? [] : rows.map(([label, , to]) => [label, to]),
        changes: now ? rows.filter(([, from, to]) => from !== to).map(([label, from, to]) => ({ label, from: from!, to })) : [],
        approveLabel: "Approve the area",
        outcome: "Customers there can order from this shop.",
        href: `/admin/outlets/${r.outletId}?tab=areas`,
      });
      continue;
    }
    const p = product.get(r.targetId ?? "");
    const href = p ? `/admin/products/${p.id}` : null;
    if (r.kind === "COMMISSION") {
      const percent = (r.payload as { percent: number }).percent;
      items.push({
        ...base,
        type: "Commission change",
        title: p?.name ?? "A removed product",
        image: p?.media[0]?.url ?? null,
        changes: [{ label: "Commission", from: (p && describeProductTerms(p)) || "Not set", to: `${percent}%` }],
        offeredCommission: percent,
        approveLabel: "Approve the change",
        outcome: "New orders use it. Orders already placed keep their old commission.",
        href,
      });
      continue;
    }
    const e = r.payload as unknown as Edit;
    const nowCategory = p?.categories[0]?.category.name ?? "None";
    const rows: Array<[string, string, string]> = p
      ? [
          ["Name", p.name, e.name],
          ["Short text", orNone(p.shortDescription), orNone(e.shortDescription)],
          ["Description", orNone(p.description), orNone(e.description)],
          ["Care guide", orNone(p.careGuide), orNone(e.careGuide)],
          ["Category", nowCategory, e.platformCategoryId ? (category.get(e.platformCategoryId) ?? nowCategory) : nowCategory],
          ["Delivery", p.deliveryRestriction === "LOCAL_ONLY" ? "Nearby only" : "Anywhere", e.deliveryRestriction === "LOCAL_ONLY" ? "Nearby only" : "Anywhere"],
          ["Photos", `${p.media.length}`, `${e.images?.length ?? 0}${JSON.stringify(p.media.map((m) => m.url)) === JSON.stringify(e.images ?? []) ? "" : ", changed"}`],
        ]
      : [];
    items.push({
      ...base,
      type: "Product edit",
      title: p?.name ?? "A removed product",
      image: p?.media[0]?.url ?? null,
      photos: e.images ?? [],
      changes: rows.filter(([, from, to]) => from !== to).map(([label, from, to]) => ({ label, from, to })),
      approveLabel: "Approve and publish",
      outcome: "Customers see the new version straight away.",
      href,
    });
  }

  for (const c of coupons) {
    if (!c.ownerOutlet) continue;
    const a = c.actions as { type: string; value: number };
    const min = (c.conditions as { rules?: Array<{ value: number }> }).rules?.[0]?.value;
    items.push({
      ...blank,
      key: `coupon-${c.id}`,
      kind: "coupon",
      id: c.id,
      type: "Big coupon",
      title: c.couponCode?.code ?? "A coupon",
      shop: c.ownerOutlet,
      at: c.createdAt,
      facts: [
        ["Discount", a.type === "PERCENT_DISCOUNT" ? `${a.value}% off` : `₹${a.value} off`],
        ["Most it takes off", c.maximumDiscount === null ? "No limit" : rupees(c.maximumDiscount)],
        ["Smallest order", min ? formatINR(min) : "Any"],
        ["Who pays for it", "The shop. It also lowers our commission."],
      ],
      approveLabel: "Approve the coupon",
      outcome: "Customers can use it straight away.",
      href: null,
    });
  }

  items.sort((a, b) => a.at.getTime() - b.at.getTime());
  return {
    items: items.slice(0, SHOWN),
    counts: { application: nApps, product: nProducts, listing: nListings, request: nRequests, coupon: nCoupons },
  };
}
