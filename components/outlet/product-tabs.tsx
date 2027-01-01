import Link from "next/link";
import { filterPill } from "@/components/admin/admin-pagination";
import { prisma } from "@/lib/prisma";

/**
 * A shop's products in two lists: what it stocks from Peace Nursery's
 * catalogue, and its own. Peace Nursery's own shops only have the first,
 * so they see no tabs.
 */
export async function ProductTabs({ slug, outletId, active }: { slug: string; outletId: string; active: "catalogue" | "own" }) {
  const [outlet, listed, own] = await Promise.all([
    prisma.outlet.findUniqueOrThrow({ where: { id: outletId }, select: { type: true } }),
    prisma.inventory.count({ where: { outletId, variant: { product: { kind: "PLATFORM" } } } }),
    prisma.product.count({ where: { ownerOutletId: outletId, kind: "OUTLET", status: { not: "ARCHIVED" } } }),
  ]);
  if (outlet.type === "OWN" && own === 0) return null;
  const tabs = [
    { key: "catalogue", href: `/outlet/${slug}/listings`, label: "From Peace Nursery", count: listed },
    { key: "own", href: `/outlet/${slug}/products`, label: "Only yours", count: own },
  ];
  return (
    <nav aria-label="Whose products" className="flex flex-wrap gap-2">
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} aria-current={t.key === active ? "page" : undefined} className={filterPill(t.key === active)}>
          {t.label}
          <span className="ml-1.5 tabular-nums opacity-70">{t.count}</span>
        </Link>
      ))}
    </nav>
  );
}
