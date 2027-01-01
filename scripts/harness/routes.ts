/**
 * Route discovery.
 *
 * Derived from the filesystem, never hand-written: a checked-in list of URLs
 * rots the first time someone adds a page, and rots silently — the suite keeps
 * passing while covering less. Globbing means a new route is covered the moment
 * it exists, and a deleted one stops being tested.
 */

import { Glob } from "bun";
import { prisma } from "@/lib/prisma";
import { SOLD_ONLINE } from "@/lib/constants";

/** Never an order another suite made: it can be deleted while this one runs. */
const anyOrder = async () =>
  (await prisma.order.findFirst({ where: { user: { email: { not: { startsWith: "pntest" } } } }, select: { id: true } }))?.id ?? null;

export type Area = "public" | "account" | "admin" | "outlet";

export type Route = {
  /** URL with route groups stripped, e.g. "/shop/[slug]". */
  url: string;
  file: string;
  dynamic: boolean;
  area: Area;
};

/**
 * Routes that require a session despite not living under /account or /admin.
 *
 * proxy.ts matches on URL prefix, so prefix is the obvious way to decide which
 * tier a route belongs to — but /checkout guards itself inside the page
 * component instead, and is every bit as private as an account page. Classing
 * it "public" made the public tier assert it renders anonymously, which it
 * rightly does not.
 */
const AUTH_REQUIRED_OUTSIDE_PREFIXES = new Set([
  "/checkout",
  // Set-a-new-password: reached only after signing in with a code.
  "/auth/reset",
]);

function areaOf(url: string): Area {
  if (url.startsWith("/admin")) return "admin";
  // The outlet panel: covered by 45-outlet.test.ts with outlet-member actors.
  if (url.startsWith("/outlet")) return "outlet";
  // The rider app: outlet staff too, covered by 48-delivery.test.ts.
  if (url.startsWith("/rider")) return "outlet";
  if (url.startsWith("/account")) return "account";
  if (AUTH_REQUIRED_OUTSIDE_PREFIXES.has(url)) return "account";
  return "public";
}

export async function discoverRoutes(): Promise<Route[]> {
  const out: Route[] = [];
  for await (const file of new Glob("app/**/page.tsx").scan(".")) {
    const normalised = file.replace(/\\/g, "/");
    const url =
      "/" +
      normalised
        .replace(/^app\//, "")
        .replace(/\/page\.tsx$/, "")
        .replace(/\([^/)]*\)\/?/g, "") // (customer), (admin)
        .replace(/@[^/]+\//g, ""); // parallel-route slots
    const clean = url.replace(/\/+$/, "") || "/";
    out.push({ url: clean, file: normalised, dynamic: clean.includes("["), area: areaOf(clean) });
  }
  return out.sort((a, b) => a.url.localeCompare(b.url));
}

export async function routesIn(area: Area): Promise<Route[]> {
  return (await discoverRoutes()).filter((r) => r.area === area);
}

/**
 * Real ids for dynamic segments, pulled from whatever the dev database happens
 * to hold. A resolver returning null means the fixture data does not exist —
 * callers skip loudly rather than failing, because an empty catalogue is not a
 * regression.
 */
const outletSlug = async () =>
  (await prisma.outlet.findFirst({ where: { status: "ACTIVE" }, select: { slug: true } }))?.slug ?? null;

export const paramResolvers: Record<string, () => Promise<string | null>> = {
  "/shop/[slug]": async () =>
    (await prisma.product.findFirst({ where: SOLD_ONLINE, select: { slug: true } }))?.slug ?? null,

  "/admin/products/[id]": async () =>
    (await prisma.product.findFirst({ select: { id: true } }))?.id ?? null,

  "/admin/rules/[id]": async () =>
    (await prisma.commerceRule.findFirst({ select: { id: true } }))?.id ?? null,

  "/admin/outlets/[id]": async () =>
    (await prisma.outlet.findFirst({ select: { id: true } }))?.id ?? null,

  "/admin/categories/[id]": async () =>
    (await prisma.category.findFirst({ select: { id: true } }))?.id ?? null,

  "/admin/coupons/[code]": async () =>
    (await prisma.couponCode.findFirst({ select: { code: true } }))?.code ?? null,

  "/store/[slug]": async () =>
    (
      await prisma.outlet.findFirst({
        where: { status: "ACTIVE", type: "PARTNER" },
        select: { slug: true },
      })
    )?.slug ?? null,

  // The outlet panel is rendered by 45-outlet.test.ts with members of a test
  // outlet; these entries keep the drift guard honest. Two-segment routes
  // can't be filled by concreteUrl, so they resolve to null and are skipped.
  ...Object.fromEntries(
    ["", "/orders", "/products", "/products/new", "/listings", "/stock", "/delivery", "/profile", "/team", "/coupons", "/activity", "/earnings", "/support", "/sales", "/qr", "/qr-report", "/stock/history"].map(
      (path) => [`/outlet/[slug]${path}`, outletSlug] as const,
    ),
  ),
  // A QR in a shop, and the cart it fills (84-in-shop covers buying).
  "/q/[code]": async () => {
    const { SOLD_IN_SHOP } = await import("@/lib/in-shop");
    return (await prisma.inventory.findFirst({ where: SOLD_IN_SHOP, select: { qrCode: true } }))?.qrCode ?? null;
  },
  "/q/cart/[slug]": outletSlug,
  "/outlet/[slug]/products/[id]": async () => null,
  "/outlet/[slug]/support/[id]": async () => null,
  "/outlet/[slug]/coupons/[code]": async () => null,
  "/outlet/[slug]/orders/[id]": async () => null,
  // A rider sees only their own drops; 58-recent-features covers the rider app.
  "/rider/deliveries/[id]": async () => null,
  // And only their own questions; 94-support-sides covers who may read them.
  "/rider/help/[id]": async () => null,

  // A city page exists only where an outlet delivers with its own riders.
  "/delivery/[city]": async () => {
    const { servedMarkets } = await import("@/lib/served-markets");
    return (await servedMarkets())[0]?.slug ?? null;
  },

  "/admin/orders/[id]": async () =>
    anyOrder(),

  "/admin/customers/[id]": async () =>
    (await prisma.user.findFirst({ select: { id: true } }))?.id ?? null,

  "/admin/riders/[id]": async () => {
    const { RIDER_WHERE } = await import("@/lib/admin/riders");
    return (await prisma.user.findFirst({ where: RIDER_WHERE, select: { id: true } }))?.id ?? null;
  },

  "/admin/support/[id]": async () =>
    (await prisma.supportTicket.findFirst({ select: { id: true } }))?.id ?? null,

  "/account/orders/[id]": async () =>
    anyOrder(),

  "/account/orders/[id]/return": async () =>
    anyOrder(),

  "/order-confirmation/[id]": async () =>
    anyOrder(),
};

/** Substitutes a resolved value into the single dynamic segment of a route. */
export async function concreteUrl(route: Route): Promise<string | null> {
  if (!route.dynamic) return route.url;
  const resolve = paramResolvers[route.url];
  if (!resolve) return null;
  const value = await resolve();
  if (!value) return null;
  return route.url.replace(/\[[^\]]+\]/, encodeURIComponent(value));
}

/**
 * An id that is syntactically plausible but cannot exist — used to assert the
 * not-found path of every dynamic route.
 */
export const BOGUS_ID = "pntest0does0not0exist";
