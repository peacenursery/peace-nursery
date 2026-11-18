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
import { LeafMark } from "@/components/shared/leaf-mark";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";
import { getProducts } from "@/lib/actions/products";
import { getCachedPublishedProductCount } from "@/lib/data/catalogue";
import { getRatingsForProducts } from "@/lib/actions/reviews";
import { getCollections } from "@/lib/actions/collections";
import { getCategories } from "@/lib/actions/categories";
import { getHomeContent, getHomeDraftContent } from "@/lib/actions/home-content";
import { can } from "@/lib/auth-guard";
import type { HomeContent, HomeSection } from "@/lib/home-content";
import {
  catalogueWhere,
  visitorCatalogue,
  type VisitorCatalogue,
} from "@/lib/delivery-availability";
import { withMarketPrices } from "@/lib/market-prices";
import { formatArrival } from "@/lib/constants";
import { CoverageNotice } from "@/components/customer/coverage-notice";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

// Tile looks go by position; the words, links and photos are home content.
const TILE_LOOKS = ["pine", "sage", "gold", "cream", "cream"] as const;

const TILE_TONES = {
  pine: "pn-band-pine",
  sage: "bg-pn-sage-200 text-pn-charcoal",
  gold: "bg-pn-gold-100 text-pn-charcoal",
  cream: "bg-pn-ivory text-pn-charcoal ring-1 ring-foreground/8",
} as const;

export default async function HomePage({ searchParams }: PageProps<"/">) {
  // The admin home-page editor frames `/?preview=1` to show its unsaved copy.
  const preview = (await searchParams).preview === "1" && (await can("content", "update"));
  const contentLoad = preview ? getHomeDraftContent() : getHomeContent();

  // Every rail shows only what the visitor's pincode can receive, at their
  // city's price — so the coverage comes first, and everything else after.
  const visitor = await visitorCatalogue();
  const available = catalogueWhere(visitor.coverage);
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
  ] = await Promise.all([
    getCollections(),
    getCategories(),
    // Only what the outlets near the visitor hold — not the courier stock.
    visitor.status === "LOCAL"
      ? getProducts({
          status: "PUBLISHED",
          available: catalogueWhere({ ...visitor.coverage, courier: [] }),
          limit: 4,
          sort: "createdAt",
          order: "desc",
          withTotal: false,
        }).then(priced)
      : Promise.resolve([]),
    contentLoad.then((c) =>
      getProducts({
        collection: c.beginners.collection || "beginner-picks",
        status: "PUBLISHED",
        available,
        limit: 4,
        sort: "name",
        order: "asc",
        withTotal: false,
      }).then(priced)
    ),
    getProducts({
      featured: true,
      status: "PUBLISHED",
      available,
      limit: 6,
      sort: "name",
      order: "asc",
      withTotal: false,
    }).then(priced),
    getCachedPublishedProductCount(),
    contentLoad,
  ]);
  const beginnerPicks = { data: beginnerPicksListed };
  const featured = { data: featuredListed };

  // A plant first: the hero's care chip only has something to say for one.
  const spotlight =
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

  const stockedCategories = new Set(
    categories.flatMap((parent) =>
      parent._count.products > 0
        ? [
            parent.slug,
            ...parent.children.flatMap((child) => [
              child.slug,
              ...child.children.map((g) => g.slug),
            ]),
          ]
        : []
    )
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
    <Stagger className="pn-heading-gap grid auto-rows-[minmax(9.5rem,auto)] grid-cols-2 gap-3 sm:grid-cols-4 sm:auto-rows-[minmax(10.5rem,auto)] md:gap-5">
      {tiles.map((tile) => (
        // Grid placement belongs on the grid item. On the inner link
        // the feature tile never spanned and the fifth tile wrapped
        // onto a row of its own.
        <StaggerItem
          key={`${tile.href}-${tile.title}`}
          className={tile.feature ? "col-span-2 sm:row-span-2" : undefined}
        >
          <Link
            href={tile.href}
            className={`group pn-panel pn-lift relative flex h-full min-h-[9.5rem] flex-col justify-end overflow-hidden p-4 sm:p-5 md:p-6 ${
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
            ) : tile.feature ? (
              <span className="absolute inset-x-3 top-3 bottom-28 overflow-hidden rounded-card md:bottom-32">
                <ImagePlaceholder
                  tone="dark"
                  label="Collection photo"
                  hint="Add a photo in Admin → Content → Home page"
                />
              </span>
            ) : (
              <LeafMark className="absolute top-4 left-4 size-5 opacity-40 duration-300 md:top-6 md:left-6" />
            )}
            {tile.eyebrow && (
              <p className="pn-eyebrow relative opacity-80">{tile.eyebrow}</p>
            )}
            <p className="pn-editorial relative mt-1.5 text-lg leading-tight font-semibold sm:text-xl md:text-2xl">
              {tile.title}
            </p>
            <span className="relative mt-3 inline-flex items-center gap-1 text-xs font-medium opacity-80">
              Browse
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
        catalogueCount={catalogueCount}
        spotlight={spotlight}
        content={content.hero}
      />
    ),
    categories: (
      <Reveal>
        <CategoryRail available={stockedCategories} title={content.categories.title} />
      </Reveal>
    ),
    vibes: tiles.length > 0 && (
      <Reveal>
        <section className="pn-section pn-container">
          <SectionHeading
            title={content.vibes.title}
            description={content.vibes.description || undefined}
            action={{ href: "/shop", label: "See everything" }}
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
        <Reveal>
          <NearYouSection visitor={visitor} products={nearbyListed} ratings={ratings} />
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
          <Stagger className="pn-heading-gap grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
            {beginnerPicks.data.map((product) => (
              <StaggerItem key={product.id}>
                <ProductCard product={product} rating={ratings[product.id]} />
              </StaggerItem>
            ))}
          </Stagger>
        </section>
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
  };

  // Admin banners go after the first section, not above it: three full-height
  // promo bands stacked on top pushed the hero — and the page's h1 — two
  // screens down, so a first-time visitor met offers before the shop.
  return (
    <>
      {content.order
        .filter((key) => !content.hidden.includes(key))
        .map((key, i) => (
          <Fragment key={key}>
            {/* The editor finds each section in the preview by this. */}
            {preview ? <div data-home-section={key}>{sections[key]}</div> : sections[key]}
            {i === 0 && <ContentBlocks page="home" />}
          </Fragment>
        ))}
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
}: {
  visitor: VisitorCatalogue;
  products: (React.ComponentProps<typeof ProductCard>["product"] & { id: string })[];
  ratings: Record<string, { average: number; count: number }>;
}) {
  const nearby = visitor.coverage.local.map((o) => o.name);
  return (
    <section className="pn-section relative isolate overflow-x-clip pn-canopy-haze">
      <div className="pn-container">
        <SectionHeading
          eyebrow="Near you"
          title="Paas ki nursery se, seedha ghar."
          description={
            visitor.status === "LOCAL"
              ? `From ${nearby.join(" and ")}, delivered by their own people.`
              : "Local nurseries deliver what they grow, usually within a day or two."
          }
          action={products.length > 0 ? { href: "/shop", label: "See all near you" } : undefined}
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

      <ul className="pn-heading-gap grid gap-4 md:grid-cols-3 md:gap-5">
        {items.map(({ icon: Icon, tone, title, body }) => (
          <li key={title} className="pn-card pn-lift group flex gap-4 p-5 md:block md:p-7">
            <IconChip tone={tone} className="shrink-0 duration-300">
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
