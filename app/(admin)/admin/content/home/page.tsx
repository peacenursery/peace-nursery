export const dynamic = "force-dynamic";

import { requirePermission } from "@/lib/auth-guard";
import { getHomeContent } from "@/lib/actions/home-content";
import { HomeContentForm } from "@/components/admin/home-content-form";
import { PageHeader } from "@/components/admin/page-header";
import { SOLD_ONLINE } from "@/lib/constants";
import { contactFrom } from "@/lib/contact-info";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Home page" };

const PAGES = [
  { value: "/shop", label: "All products" },
  { value: "/plant-match", label: "Plant match" },
  { value: "/services/diagnosis", label: "Dr. Green" },
  { value: "/our-story", label: "Our story" },
  { value: "/stores", label: "Our nurseries" },
  { value: "/contact", label: "Contact us" },
];

export default async function HomeContentPage() {
  await requirePermission("content", "read");
  const named = { select: { slug: true, name: true }, orderBy: { name: "asc" } } as const;
  const [content, categories, collections, products] = await Promise.all([
    getHomeContent(),
    prisma.category.findMany({ where: { ownerOutletId: null }, ...named }),
    prisma.collection.findMany({ where: { isActive: true }, ...named }),
    prisma.product.findMany({ where: SOLD_ONLINE, ...named }),
  ]);
  const options = {
    links: [
      ...PAGES,
      ...categories.map((c) => ({ value: `/shop?category=${c.slug}`, label: c.name })),
      ...collections.map((c) => ({ value: `/shop?collection=${c.slug}`, label: c.name })),
      ...products.map((p) => ({ value: `/shop/${p.slug}`, label: p.name })),
    ],
    collections: collections.map((c) => ({ value: c.slug, label: c.name })),
    products: products.map((p) => ({ value: p.slug, label: p.name })),
  };

  return (
    <>
      <PageHeader
        title="Home page"
        back={{ href: "/admin/content", label: "Content" }}
        description="Click any part of the preview to edit it. Products and prices stay live from the catalogue."
      />
      {/* Contact details start as what the site shows today, not as empty boxes. */}
      <HomeContentForm initial={{ ...content, contact: contactFrom(content.contact) }} options={options} />
    </>
  );
}
