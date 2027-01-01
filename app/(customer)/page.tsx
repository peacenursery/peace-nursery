export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProductCard } from "@/components/customer/product-card";
import { SectionHeading } from "@/components/customer/section-heading";
import { LocationPicker } from "@/components/customer/location-picker";
import { ContentBlocks } from "@/components/customer/content-blocks";
import { CuratedCollections } from "@/components/customer/curated-collections";
import { CategoryRail } from "@/components/customer/category-rail";
import { FounderNote } from "@/components/customer/founder-note";
import { CareGuideCards } from "@/components/customer/care-guide-cards";
import { QuizBand } from "@/components/customer/quiz-band";
import { SizeGuide } from "@/components/customer/size-guide";
import { CanopyHero } from "@/components/customer/canopy-hero";
import { Reveal, Stagger, StaggerItem } from "@/components/customer/reveal";
import {
  IconChip,
  IconHandSprout,
  IconParcelLeaf,
  IconPottedPlant,
} from "@/components/shared/icons";
import { PlantFallback } from "@/components/customer/plant-fallback";
import { getProducts } from "@/lib/products";
import { getCachedPublishedProductCount } from "@/lib/data/catalogue";
import { getRatingsForProducts } from "@/lib/actions/reviews";
import { getCollections } from "@/lib/actions/collections";
import { getCategories } from "@/lib/actions/categories";
import { getHomeContent, getHomeDraftContent } from "@/lib/actions/home-content";
import { can } from "@/lib/auth-guard";
import type { HomeContent, HomeSection } from "@/lib/home-content";
import {
  catalogueVariants,
  visitorCatalogue,
  type VisitorCatalogue,
} from "@/lib/delivery-availability";
import { withMarketPrices } from "@/lib/market-prices";
import { APP_NAME, formatArrival, SOLD_ONLINE } from "@/lib/constants";
import { SiteFooter } from "@/components/customer/site-footer";
import { contactFrom } from "@/lib/contact-info";
import { CoverageNotice } from "@/components/customer/coverage-notice";
import { ReviewsBand, NurseryGallery } from "@/components/customer/home-proof";
import { prisma } from "@/lib/prisma";

export async function generateMetadata(): Promise<Metadata> {
  const { title, description, image } = (await getHomeContent()).seo;
  return {
    // absolute: this one is the whole title, without "| Peace Nursery" after it.
    ...(title && { title: { absolute: title } }),
    ...(description && { description }),
    alternates: { canonical: "/" },
    openGraph: {
      type: "website",
      siteName: APP_NAME,
      locale: "en_IN",
      ...(title && { title }),
      ...(description && { description }),
      ...(image && { images: [image] }),
    },
  };
}

// Tile looks go by position; the words, links and photos are home content.
const TILE_LOOKS = ["pine", "sage", "gold", "cream", "cream"] as const;

const TILE_TONES = {
  pine: "pn-band-pine",
  sage: "bg-pn-sage-200 text-pn-charcoal",
  gold: "bg-pn-gold-100 text-pn-charcoal",
  cream: "bg-pn-ivory text-pn-charcoal ring-1 ring-foreground/8",
} as const;

export default async function HomePage({ searchParams }: PageProps<"/">) {
  // The admin home-page editor frames this page: "saved" as visitors see it,
  // "1" with the unsaved copy.
  const asked = (await searchParams).preview;
  const preview = (asked === "1" || asked === "saved") && (await can("content", "update"));
  const contentLoad = preview && asked === "1" ? getHomeDraftContent() : getHomeContent();

  // Every rail shows only what the visitor's pincode can receive, at their
  // city's price — so the coverage comes first, and everything else after.
  const visitor = await visitorCatalogue();
  const [available, nearby] = await Promise.all([
    catalogueVariants(visitor.coverage),
    visitor.status === "LOCAL" ? catalogueVariants({ ...visitor.coverage, courier: [] }) : null,
  ]);
  const marketId = visitor.coverage.market?.id;
  const priced = <T extends Awaited<ReturnType<typeof getProducts>>>(result: T) =>
    withMarketPrices(result.data, marketId);

  const [
    collections,
    categories,
    nearbyListed,
    beginnerPicksListed,
    featuredListed,
    catalogueCount,
    content,
    nurseries,
    reviews,
    galleryListed,
    chosen,
  ] = await Promise.all([
    getCollections(),
    getCategories(),
    // Only what the outlets near the visitor hold — not the courier stock.
    nearby
      ? getProducts({
          online: true,
          available: nearby,
          limit: 4,
          sort: "createdAt",
          order: "desc",
          withTotal: false,
        }).then(priced)
      : Promise.resolve([]),
    contentLoad.then((c) =>
      getProducts({
        collection: c.beginners.collection || "beginner-picks",
        online: true,
        available,
        limit: 4,
        sort: "name",
        order: "asc",
        withTotal: false,
      }).then(priced)
    ),
    getProducts({
      featured: true,
      online: true,
      available,
      limit: 6,
      sort: "name",
      order: "asc",
      withTotal: false,
    }).then(priced),
    getCachedPublishedProductCount(),
    contentLoad,
    // Counted for the hero: live nurseries and the cities they deliver in.
    prisma.outlet.findMany({ where: { status: "ACTIVE" }, select: { city: true } }),
    // Real, approved, written reviews only; the band hides when there are none.
    prisma.review.findMany({
      where: { isApproved: true, rating: { gte: 4 }, comment: { not: null }, product: { ...SOLD_ONLINE } },
      orderBy: { createdAt: "desc" },
      take: 3,
      select: {
        id: true,
        rating: true,
        title: true,
        comment: true,
        isVerified: true,
        user: { select: { name: true } },
        product: { select: { name: true, slug: true } },
      },
    }),
    // Real catalogue photos for the strip near the foot of the page.
    getProducts({
      online: true,
      available,
      limit: 14,
      sort: "createdAt",
      order: "desc",
      withTotal: false,
    }),
    // The product picked for the hero's card, if this visitor can get it.
    contentLoad.then((c) =>
      c.hero.spotlight
        ? getProducts({ slug: c.hero.spotlight, online: true, available, limit: 1, withTotal: false }).then(priced)
        : []
    ),
  ]);
  const counts = {
    products: catalogueCount,
    nurseries: nurseries.length,
    cities: new Set(nurseries.map((o) => o.city.trim().toLowerCase()).filter(Boolean)).size,
  };
  // Plants only: a bag of neem cake is a product, not a picture.
  const ownPhotos = content.gallery.photos
    .filter((p) => p.image)
    .map((p) => ({ href: p.href || "/shop", name: p.caption, image: p.image }));
  const catalogue = galleryListed.data
    .filter((p) => p.media[0]?.url && p.productType?.slug === "plant")
    .slice(0, 6)
    .map((p) => ({ href: `/shop/${p.slug}`, name: p.name, image: p.media[0].url, alt: p.media[0].alt }));
  const gallery = ownPhotos.length > 0 ? ownPhotos : catalogue;
  const beginnerPicks = { data: beginnerPicksListed };
  const featured = { data: featuredListed };

  // A plant first: the hero's care chip only has something to say for one.
  const spotlight =
    chosen[0] ??
    featured.data.find((p) => p.productType?.slug === "plant" && p.wateringIntervalDays) ??
    featured.data[0] ??
    null;

  const ratings = await getRatingsForProducts([
    ...new Set([...nearbyListed, ...beginnerPicks.data].map((p) => p.id)),
  ]);

  // The soonest real arrival for this pincode, for the hero's trust row.
  const sources =
    visitor.status === "LOCAL" ? visitor.coverage.local : visitor.pincode ? visitor.coverage.courier : [];
  const soonest = sources.reduce<(typeof sources)[number] | undefined>(
    (best, o) => (!best || o.etaDaysMin < best.etaDaysMin ? o : best),
    undefined
  );
  const arrival = soonest ? formatArrival(soonest.etaDaysMin, soonest.etaDaysMax) : null;

  const populated = new Set(
    collections.filter((c) => c._count.products > 0).map((c) => c.slug)
  );

  // A category is stocked when it, or a subcategory under it, holds
  // products — "Plants" holds none itself; its subcategories hold them all.
  const stockedCategories = new Set(
    categories.flatMap((parent) => {
      const children = parent.children.filter((c) => c._count.products > 0);
      return [
        ...(parent._count.products > 0 || children.length > 0 ? [parent.slug] : []),
        ...children.flatMap((child) => [child.slug, ...child.children.map((g) => g.slug)]),
      ];
    })
  );

  const collectionTiles = collections
    .filter((c) => c._count.products > 0)
    .slice(0, 4)
    .map((c) => ({
      href: `/shop?collection=${c.slug}`,
      name: c.name,
      image: c.image,
    }));

  const tiles = content.vibes.tiles
    .map((tile, i) => ({ ...tile, tone: TILE_LOOKS[i] ?? "cream", feature: i === 0 }))
    .filter((tile) => {
      if (!tile.title || !tile.href) return false;
      const collectionSlug = tile.href.match(/collection=([\w-]+)/)?.[1];
      return !collectionSlug || populated.has(collectionSlug);
    });

  const vibeTiles = (
    <Stagger className="pn-heading-gap grid auto-rows-[minmax(12rem,auto)] grid-cols-2 gap-3 sm:grid-cols-4 md:gap-5">
      {tiles.map((tile, i) => (
        // Grid placement belongs on the grid item. On the inner link
        // the feature tile never spanned and the fifth tile wrapped
        // onto a row of its own.
        <StaggerItem
          key={`${tile.href}-${tile.title}`}
          className={tile.feature ? "col-span-2 sm:row-span-2" : undefined}
        >
          <Link
            href={tile.href}
            className={`group pn-panel pn-lift relative flex h-full flex-col justify-end overflow-hidden p-4 sm:p-5 md:p-6 ${
              tile.image ? "text-pn-cream" : TILE_TONES[tile.tone]
            } ${tile.feature ? "min-h-[18rem] sm:min-h-0" : ""}`}
          >
            {tile.image ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={tile.image}
                  alt=""
                  loading="lazy"
                  className="absolute inset-0 size-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04] motion-reduce:transition-none"
                />
                <span
                  aria-hidden
                  className="absolute inset-0 bg-gradient-to-t from-pn-forest-pine/85 via-pn-forest-pine/25 to-transparent"
                />
              </>
            ) : (
              <PlantFallback
                index={i}
                className="bg-transparent"
                // Clear of the words: above them on narrow tiles, beside them from xl.
                place={
                  tile.feature
                    ? "top-5 right-5 h-[62%] w-[70%] xl:top-auto xl:bottom-[12%] xl:right-6 xl:h-[76%] xl:w-[48%]"
                    : "top-3 right-3 h-[40%] w-[60%] xl:top-auto xl:right-5 xl:bottom-6 xl:h-[60%] xl:w-[38%]"
                }
              />
            )}
            <p className={`pn-editorial relative mt-1.5 text-lg leading-tight font-semibold text-balance xl:text-xl 2xl:text-2xl ${tile.image ? "" : "xl:max-w-[52%]"}`}>
              {tile.title}
            </p>
            <span className="relative mt-3 inline-flex items-center gap-1 text-xs font-medium opacity-80">
              {content.vibes.tileLabel}
              <ArrowRight
                className="size-3.5 duration-300"
                aria-hidden
              />
            </span>
          </Link>
        </StaggerItem>
      ))}
    </Stagger>
  );

  const sections: Record<HomeSection, React.ReactNode> = {
    hero: (
      <CanopyHero
        pincode={visitor.pincode ?? undefined}
        arrival={arrival}
        local={visitor.status === "LOCAL"}
        counts={counts}
        spotlight={spotlight}
        content={content.hero}
      />
    ),
    categories: (
      <Reveal>
        <CategoryRail available={stockedCategories} content={content.categories} />
      </Reveal>
    ),
    vibes: tiles.length > 0 && (
      <Reveal>
        <section className="pn-section pn-container">
          <SectionHeading
            title={content.vibes.title}
            description={content.vibes.description || undefined}
            action={content.vibes.actionLabel ? { href: "/shop", label: content.vibes.actionLabel } : undefined}
          />
          {vibeTiles}
        </section>
      </Reveal>
    ),
    collections: (
      <>
        <Reveal>
          <CuratedCollections
            tiles={collectionTiles}
            title={content.collections.title}
            action={
              content.collections.actionLabel
                ? { href: "/shop", label: content.collections.actionLabel }
                : undefined
            }
          />
        </Reveal>
      </>
    ),
    beginners: beginnerPicks.data.length > 0 && (
          <Reveal>
            <section className="pn-section pn-container">
              <SectionHeading
                title={content.beginners.title}
                description={content.beginners.description || undefined}
                action={
                  content.beginners.actionLabel
                    ? {
                        href: `/shop?collection=${content.beginners.collection || "beginner-picks"}`,
                        label: content.beginners.actionLabel,
                      }
                    : undefined
                }
              />
              <Stagger className="pn-heading-gap -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-4 md:gap-5 md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden">
                {beginnerPicks.data.map((product) => (
                  <StaggerItem key={product.id} className="w-[68vw] max-w-[17rem] shrink-0 snap-start md:w-auto md:max-w-none">
                    <ProductCard product={product} rating={ratings[product.id]} />
                  </StaggerItem>
                ))}
              </Stagger>
            </section>
          </Reveal>
    ),
    // What the nurseries near a set pincode hold. The editor shows it without one.
    near: (visitor.status !== "UNSET" || preview) && (
      <Reveal>
        <NearYouSection visitor={visitor} products={nearbyListed} ratings={ratings} content={content.near} />
      </Reveal>
    ),
    story: (
      <Reveal>
        <FounderNote content={content.story} />
      </Reveal>
    ),
    quiz: (
      <Reveal>
        <QuizBand content={content.quiz} />
      </Reveal>
    ),
    care: (
      <Reveal>
        <CareGuideCards content={content.care} />
      </Reveal>
    ),
    sizes: (
      <Reveal>
        <SizeGuide content={content.sizes} />
      </Reveal>
    ),
    trust: (
      <Reveal>
        <Trust content={content.trust} />
      </Reveal>
    ),
    reviews: reviews.length > 0 && (
      <Reveal>
        <ReviewsBand content={content.reviews} reviews={reviews} />
      </Reveal>
    ),
    gallery: (ownPhotos.length > 0 || gallery.length >= 3) && (
      <Reveal>
        <NurseryGallery content={content.gallery} photos={gallery} />
      </Reveal>
    ),
  };

  // Admin banners go after the story, not above the shop: promo bands stacked
  // under the hero pushed the products two screens down. Without a story
  // section they follow the product row, else the first section.
  const visible = content.order.filter((key) => !content.hidden.includes(key) && sections[key]);
  const bannersAfter = (["story", "near", "beginners"] as const).find((k) => visible.includes(k)) ?? visible[0];
  return (
    <>
      {visible.map((key) => (
        <Fragment key={key}>
          {/* The editor finds each section in the preview by this. */}
          {preview ? <div data-home-section={key}>{sections[key]}</div> : sections[key]}
          {key === bannersAfter && <ContentBlocks page="home" />}
        </Fragment>
      ))}
      {/* The layout's footer can't know this is a preview, so the unsaved one stands in for it. */}
      {preview && (
        <div data-home-section="footer">
          <style>{"main:has([data-home-section]) + footer { display: none }"}</style>
          <SiteFooter footer={content.footer} contact={contactFrom(content.contact)} />
        </div>
      )}
    </>
  );
}

/**
 * What the nurseries near the visitor hold — the "Near you" band (Guide §11).
 * Without a pincode it asks for one; without a nearby nursery it says so
 * plainly and points at what still ships.
 */
function NearYouSection({
  visitor,
  products,
  ratings,
  content,
}: {
  visitor: VisitorCatalogue;
  content: HomeContent["near"];
  products: (React.ComponentProps<typeof ProductCard>["product"] & { id: string })[];
  ratings: Record<string, { average: number; count: number }>;
}) {
  const nearby = visitor.coverage.local.map((o) => o.name);
  return (
    <section className="pn-section relative isolate overflow-x-clip pn-canopy-haze">
      <div className="pn-container">
        <SectionHeading
          title={content.title}
          description={
            (visitor.status === "LOCAL"
              ? content.localDescription.replaceAll("{nurseries}", nearby.join(" and "))
              : content.description) || undefined
          }
          action={products.length > 0 && content.actionLabel ? { href: "/shop", label: content.actionLabel } : undefined}
        />

        {products.length > 0 ? (
          <Stagger className="pn-heading-gap grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-5">
            {products.map((product) => (
              <StaggerItem key={product.slug}>
                <ProductCard product={product} rating={ratings[product.id]} />
              </StaggerItem>
            ))}
          </Stagger>
        ) : (
          <div className="pn-card pn-heading-gap flex max-w-xl flex-col items-start gap-4 p-6 md:p-7">
            <IconChip tone="sage">
              <IconPottedPlant className="size-7" />
            </IconChip>
            {visitor.status === "UNSET" ? (
              <>
                <p className="max-w-md text-sm">
                  Which nurseries deliver to you depends on your pincode.
                </p>
                <LocationPicker />
              </>
            ) : visitor.status === "NONE" ? (
              <CoverageNotice visitor={visitor} />
            ) : (
              <>
                <p className="max-w-md text-sm">
                  No nursery delivers to {visitor.pincode} directly yet. Our own
                  nursery still ships to you by courier.
                </p>
                <Button variant="outline" size="lg" asChild>
                  <Link href="/shop">Browse what ships</Link>
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

const TRUST_ART = [
  { icon: IconPottedPlant, tone: "sage" },
  { icon: IconParcelLeaf, tone: "gold" },
  { icon: IconHandSprout, tone: "sage" },
] as const;

function Trust({ content }: { content: HomeContent["trust"] }) {
  const items = content.items
    .map((item, i) => ({ ...item, ...TRUST_ART[i % TRUST_ART.length] }))
    .filter((item) => item.title);
  if (items.length === 0) return null;

  return (
    <section className="pn-section pn-container relative isolate overflow-x-clip">
      <SectionHeading title={content.title} />

      <ul className="pn-heading-gap grid divide-y divide-pn-neutral-300 border-y border-pn-neutral-300 md:grid-cols-3 md:divide-x md:divide-y-0">
        {items.map(({ icon: Icon, tone, title, body }) => (
          <li key={title} className="flex gap-4 py-6 md:block md:px-7 md:py-8 md:first:pl-0 md:last:pr-0">
            <IconChip tone={tone} className="shrink-0">
              <Icon className="size-7" />
            </IconChip>
            <div className="min-w-0">
              <h3 className="pn-card-title md:mt-5">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground md:mt-2">
                {body}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
