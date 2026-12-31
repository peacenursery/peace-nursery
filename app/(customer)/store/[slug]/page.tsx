export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import {
  BadgeCheck,
  Banknote,
  CalendarDays,
  MapPin,
  Clock,
  PackageCheck,
  ShieldCheck,
  Star,
  Truck,
  Users,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getProducts } from "@/lib/products";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { getRatingsForProducts } from "@/lib/actions/reviews";
import { catalogueVariants, outletCatalogueVariants, visitorCatalogue } from "@/lib/delivery-availability";
import { withMarketPrices } from "@/lib/market-prices";
import { qualityScore } from "@/lib/quality";
import { hourLabel } from "@/lib/datetime";
import { QUALITY_MIN_DELIVERIES, QUALITY_WINDOW_DAYS, SOLD_ONLINE } from "@/lib/constants";
import { ProductCard } from "@/components/customer/product-card";
import { EmptyState } from "@/components/customer/empty-state";
import { StarRating } from "@/components/customer/star-rating";
import { StoreHeader } from "@/components/customer/store-header";

const DAY = 86_400_000;

async function loadStore(slug: string) {
  return prisma.outlet.findFirst({
    where: { slug, status: "ACTIVE" },
    select: {
      id: true,
      name: true,
      type: true,
      legalName: true,
      about: true,
      logo: true,
      banner: true,
      addressLine1: true,
      addressLine2: true,
      city: true,
      state: true,
      pincode: true,
      gstin: true,
      email: true,
      phone: true,
      openHour: true,
      closeHour: true,
      pausedUntil: true,
      prepDays: true,
      codEnabled: true,
      courierEnabled: true,
      courierEtaDaysMin: true,
      courierEtaDaysMax: true,
      createdAt: true,
      serviceAreas: { where: { isActive: true }, select: { name: true } },
      categories: { select: { id: true, name: true }, orderBy: { name: "asc" } },
    },
  });
}

/**
 * The public track record. Every number is computed from orders this outlet
 * actually delivered, so nothing here is self-reported.
 */
async function trackRecord(outletId: string) {
  const since = new Date(Date.now() - QUALITY_WINDOW_DAYS * DAY);
  const [delivered, delivered30, customers, recent, offered, quality, lines] = await Promise.all([
    prisma.delivery.count({ where: { outletId, status: "DELIVERED" } }),
    prisma.delivery.count({ where: { outletId, status: "DELIVERED", deliveredAt: { gte: new Date(Date.now() - 30 * DAY) } } }),
    prisma.order.groupBy({ by: ["userId"], where: { deliveries: { some: { outletId, status: "DELIVERED" } } } }),
    prisma.delivery.findMany({
      where: { outletId, status: "DELIVERED", deliveredAt: { gte: since } },
      select: { createdAt: true, deliveredAt: true },
    }),
    // Offers it answered in the window: accepted (has acceptedAt) or declined.
    prisma.delivery.groupBy({
      by: ["status"],
      where: { outletId, createdAt: { gte: since }, OR: [{ acceptedAt: { not: null } }, { status: "REJECTED" }] },
      _count: true,
    }),
    qualityScore(outletId),
    // ponytail: newest 2000 delivered lines decide whose reviews count; page it if a store outgrows that.
    prisma.orderItem.findMany({
      where: { outletId, cancelledAt: null, delivery: { status: "DELIVERED" } },
      select: { order: { select: { userId: true } }, variant: { select: { productId: true } } },
      orderBy: { order: { createdAt: "desc" } },
      take: 2000,
    }),
  ]);

  const hours = recent
    .map((d) => (d.deliveredAt!.getTime() - d.createdAt.getTime()) / 3_600_000)
    .sort((a, b) => a - b);
  const medianHours = hours.length ? hours[Math.floor(hours.length / 2)] : null;

  const answered = offered.reduce((a, r) => a + r._count, 0);
  const declined = offered.find((r) => r.status === "REJECTED")?._count ?? 0;
  const acceptRate = answered >= 5 ? (answered - declined) / answered : null;

  // Reviews count toward the store only when the reviewer got that product from it.
  const pairs = [...new Map(lines.map((l) => [`${l.order.userId}|${l.variant.productId}`, { userId: l.order.userId, productId: l.variant.productId }])).values()];
  const reviews = pairs.length
    ? await prisma.review.findMany({
        where: { isApproved: true, product: SOLD_ONLINE, OR: pairs },
        select: {
          id: true,
          rating: true,
          title: true,
          comment: true,
          isVerified: true,
          createdAt: true,
          user: { select: { name: true } },
          product: { select: { name: true, slug: true } },
        },
        orderBy: { createdAt: "desc" },
      })
    : [];
  const distribution = [5, 4, 3, 2, 1].map((stars) => ({ stars, count: reviews.filter((r) => r.rating === stars).length }));
  const average = reviews.length ? reviews.reduce((a, r) => a + r.rating, 0) / reviews.length : null;

  return { delivered, delivered30, customers: customers.length, medianHours, acceptRate, quality, reviews, distribution, average };
}

export async function generateMetadata(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const store = await loadStore(slug);
  // Before the shell streams, so an unknown store answers a real 404.
  if (!store) notFound();
  return { title: store.name, description: store.about ?? undefined, alternates: { canonical: `/store/${slug}` } };
}

/**
 * A store's public page (plan §9.1), for own and partner outlets alike:
 * everything it sells right now, the seller details the E-Commerce Rules
 * require, and a track record computed from real deliveries — orders,
 * customers, speed, acceptance, complaint-free rate and reviews from people
 * who received their order from this store.
 */
export default async function StorePage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const search = await props.searchParams;
  const store = await loadStore(slug);
  if (!store) notFound();

  const visitor = await visitorCatalogue();
  // With a pincode, only what this store itself can send there — the
  // visitor's coverage narrowed to this one outlet — at the visitor's prices.
  // Without one, everything it sells, at national prices.
  const reach = visitor.pincode
    ? {
        ...visitor.coverage,
        local: visitor.coverage.local.filter((o) => o.id === store.id),
        courier: visitor.coverage.courier.filter((o) => o.id === store.id),
      }
    : null;
  const reachesVisitor = !reach || reach.local.length + reach.courier.length > 0;

  const sellable = !reachesVisitor ? null : reach ? catalogueVariants(reach) : outletCatalogueVariants(store.id);

  const [listing, record] = await Promise.all([
    sellable?.then((available) =>
      getProducts({
        online: true,
        available,
        page: Number(search.page) || 1,
        limit: 48,
        sort: "name",
        order: "asc",
        withCategories: true,
      })
    ) ?? null,
    trackRecord(store.id),
  ]);
  const [products, ratings] = await Promise.all([
    withMarketPrices(listing?.data ?? [], visitor.coverage.market?.id),
    getRatingsForProducts(listing?.data.map((p) => p.id) ?? []),
  ]);
  const own = store.type === "OWN";

  const ownProducts = products.filter((p) => p.kind === "OUTLET");
  const stocked = products.filter((p) => p.kind !== "OUTLET");
  const groups = [
    ...store.categories.map((c) => ({
      name: c.name,
      items: ownProducts.filter((p) => p.categories?.some((pc) => pc.categoryId === c.id)),
    })),
    {
      name: store.categories.length ? "More from the nursery" : "From the nursery",
      items: ownProducts.filter((p) => !p.categories?.some((pc) => store.categories.some((c) => c.id === pc.categoryId))),
    },
    { name: own ? "In stock here" : "Peace Nursery picks, stocked here", items: stocked },
  ].filter((g) => g.items.length > 0);

  const q = record.quality;
  const stats = [
    {
      icon: Star,
      label: "Rating",
      value: record.average ? record.average.toFixed(1) : "New",
      hint: record.reviews.length ? `${record.reviews.length} verified reviews` : "No reviews yet",
    },
    { icon: PackageCheck, label: "Orders delivered", value: record.delivered.toLocaleString("en-IN"), hint: `${record.delivered30} in the last 30 days` },
    { icon: Users, label: "Customers served", value: record.customers.toLocaleString("en-IN"), hint: "Different people, all time" },
    {
      icon: Clock,
      label: "Typical delivery",
      value: record.medianHours === null ? "—" : record.medianHours < 24 ? "Same day" : `${Math.round(record.medianHours / 24)} day${Math.round(record.medianHours / 24) === 1 ? "" : "s"}`,
      hint: `Median, order to doorstep, last ${QUALITY_WINDOW_DAYS} days`,
    },
    {
      icon: ShieldCheck,
      label: "Complaint-free",
      value: q.score === null ? "—" : `${Math.round(q.score * 100)}%`,
      hint: q.score === null ? `Scored after ${QUALITY_MIN_DELIVERIES} deliveries (${q.delivered} so far)` : `Of ${q.delivered} deliveries, last ${QUALITY_WINDOW_DAYS} days`,
    },
    {
      icon: BadgeCheck,
      label: "Orders accepted",
      value: record.acceptRate === null ? "—" : `${Math.round(record.acceptRate * 100)}%`,
      hint: `Of orders offered, last ${QUALITY_WINDOW_DAYS} days`,
    },
  ];

  return (
    <div className="pb-16">
      <StoreHeader
        name={store.name}
        logo={store.logo}
        banner={store.banner}
        own={own}
        city={store.city}
        state={store.state}
        meta={
          <>
            {record.average && (
              <span className="inline-flex items-center gap-1.5">
                <StarRating value={Math.round(record.average)} readonly size="sm" />
                {record.average.toFixed(1)} ({record.reviews.length})
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="size-4" aria-hidden />
              On Peace Nursery since {store.createdAt.toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}
            </span>
          </>
        }
      />

      <div className="pn-container mt-8 space-y-10">
        <section aria-labelledby="track-record">
          <h2 id="track-record" className="text-xl">Track record</h2>
          <p className="mt-1 text-sm text-muted-foreground">Worked out from real deliveries. The nursery can&apos;t edit these.</p>
          <dl className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            {stats.map((s) => (
              <div key={s.label} className="pn-card p-4">
                <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <s.icon className="size-3.5" aria-hidden />
                  {s.label}
                </dt>
                <dd className="mt-1 text-2xl font-semibold">{s.value}</dd>
                <dd className="mt-0.5 text-xs text-muted-foreground">{s.hint}</dd>
              </div>
            ))}
          </dl>
        </section>

        <div className="grid gap-10 lg:grid-cols-[1fr_320px]">
          <div className="min-w-0 space-y-10">
            {!reachesVisitor ? (
              <EmptyState
                variant="outline"
                title={`${store.name} doesn't deliver to ${visitor.pincode}`}
                body="Its plants can't be ordered to that pincode. Change your pincode, or see what delivers there."
                action={{ href: "/shop", label: "Shop what delivers to you" }}
              />
            ) : groups.length === 0 ? (
              <EmptyState
                variant="outline"
                title="Nothing in stock right now"
                body="This nursery has nothing listed at the moment."
                action={{ href: "/shop", label: "Browse the shop" }}
              />
            ) : (
              groups.map((g) => (
                <section key={g.name}>
                  <h2 className="text-xl">
                    {g.name} <span className="text-base font-normal text-muted-foreground">({g.items.length})</span>
                  </h2>
                  <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3">
                    {g.items.map((p) => (
                      <ProductCard key={p.id} product={p} rating={ratings[p.id]} />
                    ))}
                  </div>
                </section>
              ))
            )}
            {listing && listing.total > 0 && (
              <AdminPagination page={listing.page} totalPages={listing.totalPages} total={listing.total} pathname={`/store/${slug}`} searchParams={search} noun={["product", "products"]} />
            )}

            <section aria-labelledby="reviews">
              <h2 id="reviews" className="text-xl">What customers say</h2>
              <p className="mt-1 text-sm text-muted-foreground">Only from people who received their order from {store.name}.</p>
              {record.reviews.length === 0 ? (
                <p className="mt-4 text-sm text-muted-foreground">No reviews yet.</p>
              ) : (
                <div className="mt-4 grid gap-6 md:grid-cols-[220px_1fr]">
                  <div>
                    <p className="text-4xl font-semibold">{record.average!.toFixed(1)}</p>
                    <StarRating value={Math.round(record.average!)} readonly size="sm" className="mt-1" />
                    <p className="mt-1 text-sm text-muted-foreground">{record.reviews.length} reviews</p>
                    <ul className="mt-4 space-y-1.5">
                      {record.distribution.map((d) => (
                        <li key={d.stars} className="flex items-center gap-2 text-xs">
                          <span className="w-3 text-right">{d.stars}</span>
                          <Star className="size-3 fill-pn-marigold text-pn-marigold" aria-hidden />
                          <span className="h-2 flex-1 overflow-hidden rounded-full bg-pn-sage-100">
                            <span className="block h-full rounded-full bg-pn-marigold" style={{ width: `${(d.count / record.reviews.length) * 100}%` }} />
                          </span>
                          <span className="w-6 text-muted-foreground">{d.count}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <ul className="divide-y divide-border">
                    {record.reviews.slice(0, 8).map((r) => (
                      <li key={r.id} className="py-4 first:pt-0">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <StarRating value={r.rating} readonly size="sm" />
                          {r.title && <span className="font-medium">{r.title}</span>}
                        </div>
                        {r.comment && <p className="mt-1.5 text-sm">{r.comment}</p>}
                        <p className="mt-1.5 text-xs text-muted-foreground">
                          {r.user.name?.split(" ")[0] ?? "A customer"}
                          {r.isVerified && " · Verified purchase"} · {r.createdAt.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })} ·{" "}
                          <Link href={`/shop/${r.product.slug}`} className="underline-offset-4 hover:underline">
                            {r.product.name}
                          </Link>
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </div>

          <aside className="space-y-4 lg:sticky lg:top-40 lg:self-start">
            {store.about && (
              <div className="pn-card p-5">
                <h2 className="text-base">About</h2>
                <p className="mt-2 text-sm text-muted-foreground">{store.about}</p>
              </div>
            )}

            <div className="pn-card space-y-3 p-5 text-sm">
              <h2 className="text-base">Delivery &amp; ordering</h2>
              <Fact icon={MapPin} label="Delivers to">
                {store.serviceAreas.map((a) => a.name).join(", ") || "Nearby areas"}
              </Fact>
              <Fact icon={Clock} label="Open">
                {pausedLabel(store.pausedUntil) ? (
                  <span className="font-medium text-pn-warning-ink">{pausedLabel(store.pausedUntil)}</span>
                ) : (
                  <>
                    {hourLabel(store.openHour)} to {hourLabel(store.closeHour)}, every day
                  </>
                )}
              </Fact>
              <Fact icon={PackageCheck} label="Packing time">
                {store.prepDays === 0 ? "Packed the same day" : `${store.prepDays} day${store.prepDays === 1 ? "" : "s"} to prepare`}
              </Fact>
              <Fact icon={Banknote} label="Cash on delivery">
                {store.codEnabled ? "Available" : "Not offered, pay online"}
              </Fact>
              {store.courierEnabled && (
                <Fact icon={Truck} label="Courier">
                  Ships across India in {store.courierEtaDaysMin}–{store.courierEtaDaysMax} days
                </Fact>
              )}
            </div>

            <div className="pn-card p-5 text-sm">
              <h2 className="text-base">Seller details</h2>
              <dl className="mt-2 space-y-1 text-muted-foreground">
                <div className="font-medium text-foreground">{store.legalName ?? store.name}</div>
                <div>
                  {[store.addressLine1, store.addressLine2].filter(Boolean).join(", ")}, {store.city}, {store.state} {store.pincode}
                </div>
                {store.gstin && <div>GSTIN: {store.gstin}</div>}
                {(store.email || store.phone) && <div>Grievances: {[store.email, store.phone].filter(Boolean).join(" · ")}</div>}
              </dl>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

function Fact({ icon: Icon, label, children }: { icon: typeof MapPin; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-pn-green-700" aria-hidden />
      <div>
        <div className="text-xs text-muted-foreground">{label}</div>
        <div>{children}</div>
      </div>
    </div>
  );
}

/** "Not taking orders right now, back Sat 9:00 am", or null while it's open. */
function pausedLabel(until: Date | null): string | null {
  if (!until || until.getTime() <= Date.now()) return null;
  const back =
    until.getTime() - Date.now() < 7 * 86_400_000
      ? `, back ${until.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", hour: "numeric", minute: "2-digit" })}`
      : "";
  return `Not taking orders right now${back}`;
}
