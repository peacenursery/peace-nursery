export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { MapPin } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getProducts } from "@/lib/actions/products";
import { getRatingsForProducts } from "@/lib/actions/reviews";
import { visitorCatalogue } from "@/lib/delivery-availability";
import { ProductCard } from "@/components/customer/product-card";
import { EmptyState } from "@/components/customer/empty-state";

async function loadStore(slug: string) {
  return prisma.outlet.findFirst({
    where: { slug, status: "ACTIVE", type: "PARTNER" },
    select: {
      id: true,
      name: true,
      legalName: true,
      about: true,
      logo: true,
      banner: true,
      addressLine1: true,
      city: true,
      state: true,
      pincode: true,
      gstin: true,
      email: true,
      phone: true,
      serviceAreas: { where: { isActive: true }, select: { name: true } },
      categories: { select: { id: true, name: true }, orderBy: { name: "asc" } },
    },
  });
}

export async function generateMetadata(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const store = await loadStore(slug);
  // Before the shell streams, so an unknown store answers a real 404.
  if (!store) notFound();
  return { title: store.name, description: store.about ?? undefined, alternates: { canonical: `/store/${slug}` } };
}

/**
 * A partner nursery's store page (plan §9.1): its own products, grouped by
 * its own categories, and the seller details the E-Commerce Rules require.
 * Platform products are never listed here — they are Peace Nursery's.
 */
export default async function StorePage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const store = await loadStore(slug);
  if (!store) notFound();

  const [{ data: products }, visitor] = await Promise.all([
    getProducts({
      status: "PUBLISHED",
      available: { kind: "OUTLET", ownerOutletId: store.id },
      limit: 60,
      sort: "name",
      order: "asc",
      withTotal: false,
      withCategories: true,
    }),
    visitorCatalogue(),
  ]);
  const ratings = await getRatingsForProducts(products.map((p) => p.id));
  const reachesVisitor = visitor.coverage.local.some((o) => o.id === store.id);

  const groups = [
    ...store.categories.map((c) => ({
      name: c.name,
      items: products.filter((p) => p.categories?.some((pc) => pc.categoryId === c.id)),
    })),
    {
      name: store.categories.length ? "More from the nursery" : "",
      items: products.filter(
        (p) => !p.categories?.some((pc) => store.categories.some((c) => c.id === pc.categoryId))
      ),
    },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="pb-16">
      <section className="relative isolate overflow-hidden bg-pn-sage-100">
        {store.banner && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={store.banner} alt="" className="absolute inset-0 -z-10 size-full object-cover opacity-40" />
        )}
        <div className="pn-container flex items-center gap-4 py-10">
          {store.logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={store.logo} alt="" className="size-16 rounded-full bg-pn-ivory object-cover" />
          )}
          <div>
            <h1>{store.name}</h1>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
              <MapPin className="size-4" aria-hidden />
              {store.city} · delivers to {store.serviceAreas.map((a) => a.name).join(", ") || "nearby areas"}
            </p>
          </div>
        </div>
      </section>

      <div className="pn-container mt-8 space-y-10">
        {store.about && <p className="max-w-2xl text-muted-foreground">{store.about}</p>}

        {visitor.pincode && !reachesVisitor && (
          <p className="pn-card p-4 text-sm">
            {store.name} doesn&apos;t deliver to {visitor.pincode}. You can look, but these
            can&apos;t be ordered to that pincode.
          </p>
        )}

        {groups.length === 0 ? (
          <EmptyState
            variant="outline"
            title="Nothing listed yet"
            body="This nursery hasn't put its own plants up yet."
            action={{ href: "/shop", label: "Browse the shop" }}
          />
        ) : (
          groups.map((g) => (
            <section key={g.name || "all"}>
              {g.name && <h2 className="text-xl">{g.name}</h2>}
              <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
                {g.items.map((p) => (
                  <ProductCard key={p.id} product={p} rating={ratings[p.id]} />
                ))}
              </div>
            </section>
          ))
        )}

        <details className="pn-card max-w-2xl p-4 text-sm">
          <summary className="cursor-pointer font-medium">Seller details</summary>
          <dl className="mt-3 space-y-1 text-muted-foreground">
            <div>{store.legalName ?? store.name}</div>
            <div>
              {store.addressLine1}, {store.city}, {store.state} {store.pincode}
            </div>
            {store.gstin && <div>GSTIN: {store.gstin}</div>}
            {(store.email || store.phone) && (
              <div>Grievances: {[store.email, store.phone].filter(Boolean).join(" · ")}</div>
            )}
          </dl>
        </details>
      </div>
    </div>
  );
}
