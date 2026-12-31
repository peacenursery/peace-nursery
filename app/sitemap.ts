import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { SITE_URL, SOLD_ONLINE } from "@/lib/constants";
import { servedMarkets } from "@/lib/served-markets";

/**
 * Next.js serves this at /sitemap.xml automatically.
 *
 * Only publicly reachable, indexable pages belong here. Account, cart,
 * checkout and admin routes are excluded — they are either behind auth or
 * per-visitor, and listing them invites crawlers to hammer routes that will
 * only redirect.
 *
 * The catalogue is small today (tens of rows), so one query set is fine. Past
 * roughly 50,000 URLs the sitemap has to be split into an index plus paginated
 * children, and this function should become `generateSitemaps`.
 */
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [products, categories, collections, stores, cities] = await Promise.all([
    prisma.product.findMany({
      where: { ...SOLD_ONLINE },
      select: { slug: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.category.findMany({
      where: { isActive: true, ownerOutletId: null },
      select: { slug: true, updatedAt: true },
    }),
    prisma.collection.findMany({
      where: { isActive: true },
      select: { slug: true, updatedAt: true },
    }),
    // Same rule as /store/[slug]: every live store, own or partner.
    prisma.outlet.findMany({
      where: { status: "ACTIVE" },
      select: { slug: true, updatedAt: true },
    }),
    // Cities an outlet really delivers to (PRD §13: no pages for places we don't serve).
    servedMarkets(),
  ]);

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: SITE_URL, lastModified: new Date(), changeFrequency: "daily", priority: 1 },
    {
      url: `${SITE_URL}/shop`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.9,
    },
    // Editorial and tool pages. They change about as often as the brand does,
    // hence "monthly" — but they are the pages a search for "plant nursery
    // Hazaribagh" should be able to land on.
    { url: `${SITE_URL}/stores`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.6 },
    {
      url: `${SITE_URL}/our-story`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${SITE_URL}/plant-match`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${SITE_URL}/services/diagnosis`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${SITE_URL}/contact`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${SITE_URL}/privacy`,
      lastModified: new Date(),
      changeFrequency: "yearly",
      priority: 0.2,
    },
    {
      url: `${SITE_URL}/terms`,
      lastModified: new Date(),
      changeFrequency: "yearly",
      priority: 0.2,
    },
  ];

  return [
    ...staticRoutes,
    ...products.map((p) => ({
      url: `${SITE_URL}/shop/${p.slug}`,
      lastModified: p.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    ...categories.map((c) => ({
      url: `${SITE_URL}/shop?category=${c.slug}`,
      lastModified: c.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
    ...stores.map((o) => ({
      url: `${SITE_URL}/store/${o.slug}`,
      lastModified: o.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
    ...cities.map((m) => ({
      url: `${SITE_URL}/delivery/${m.slug}`,
      lastModified: m.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    ...collections.map((c) => ({
      url: `${SITE_URL}/shop?collection=${c.slug}`,
      lastModified: c.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
  ];
}
