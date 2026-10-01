export const dynamic = "force-dynamic";

import type { Metadata } from "next";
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
import { NatureAccent } from "@/components/shared/nature-accent";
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
import { resolveCustomerLocation, resolveServiceZone } from "@/lib/location";
import {
  isWithinOperatingHours,
  resolveQuickBadgeAvailability,
} from "@/lib/delivery-availability";
import { QUICK_ETA_DEFAULT_MINUTES, QUICK_COMMERCE_ENABLED, formatQuickEta } from "@/lib/constants";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const VIBE_TILES = [
  {
    href: "/shop?collection=bedroom-plants",
    eyebrow: "For the bedroom",
    title: "Quiet, leafy, low light",
    feature: true,
    tone: "pine",
  },
  {
    href: "/shop?collection=beginner-picks",
    eyebrow: "First plant",
    title: "Hard to kill",
    feature: false,
    tone: "sage",
  },
  {
    href: "/shop?collection=under-500",
    eyebrow: "Under ₹500",
    title: "Small spend, big change",
    feature: false,
    tone: "gold",
  },
  {
    href: "/shop?category=pots-planters",
    eyebrow: "Pots & planters",
    title: "Give it a good home",
    feature: false,
    tone: "cream",
  },
  {
    href: "/shop?category=plant-care",
    eyebrow: "Plant care",
    title: "Soil, feed, first aid",
    feature: false,
    tone: "cream",
  },
] as const;

const TILE_TONES = {
  pine: "pn-band-pine",
  sage: "bg-pn-sage-200 text-pn-charcoal",
  gold: "bg-pn-gold-100 text-pn-charcoal",
  cream: "bg-pn-ivory text-pn-charcoal ring-1 ring-foreground/8",
} as const;

export default async function HomePage() {
  // The visitor's location and the catalogue reads are independent, so they
  // start together. Location is a short chain of its own (cookie or default
  // address, then the zone lookup); sequencing it ahead of the product queries
  // put that whole chain on the critical path for nothing.
  const locationAndZone = resolveCustomerLocation().then(async (found) => ({
    location: found,
    zone: found
      ? await resolveServiceZone(found.pincode, found.lat, found.lng)
      : null,
  }));

  const [
    { location, zone },
    collections,
    categories,
    quickCandidates,
    beginnerPicks,
    featured,
    catalogueCount,
  ] = await Promise.all([
    locationAndZone,
    getCollections(),
    getCategories(),
    QUICK_COMMERCE_ENABLED
      ? getProducts({
          commerceMode: "QUICK",
          status: "PUBLISHED",
          limit: 8,
          sort: "name",
          order: "asc",
          withTotal: false,
        })
      : Promise.resolve({ data: [] as Awaited<ReturnType<typeof getProducts>>["data"] }),
    getProducts({
      collection: "beginner-picks",
      status: "PUBLISHED",
      limit: 4,
      sort: "name",
      order: "asc",
      withTotal: false,
    }),
    getProducts({
      featured: true,
      status: "PUBLISHED",
      limit: 6,
      sort: "name",
      order: "asc",
      withTotal: false,
    }),
    getCachedPublishedProductCount(),
  ]);

  // A plant first: the hero's care chip only has something to say for one.
  const spotlight =
    featured.data.find((p) => p.productType?.slug === "plant" && p.wateringIntervalDays) ??
    featured.data[0] ??
    null;

  // Availability and ratings don't depend on each other. Ratings are asked for
  // every Quick candidate rather than only the ones that turn out to be
  // available: at most eight ids, and it lets the two queries run together
  // instead of one after the other.
  const [quickReadyIds, ratings] = await Promise.all([
    QUICK_COMMERCE_ENABLED
      ? resolveQuickBadgeAvailability(quickCandidates.data, zone)
      : Promise.resolve(new Set<string>()),
    getRatingsForProducts([
      ...new Set([
        ...quickCandidates.data.map((p) => p.id),
        ...beginnerPicks.data.map((p) => p.id),
      ]),
    ]),
  ]);
  const quickReady = quickCandidates.data.filter((p) => quickReadyIds.has(p.id));

  const quickOpen =
    QUICK_COMMERCE_ENABLED &&
    Boolean(zone?.quickEnabled) &&
    isWithinOperatingHours(zone?.operatingHours ?? null);
  const quickEta = quickOpen
    ? formatQuickEta(zone?.quickEtaMinutes ?? QUICK_ETA_DEFAULT_MINUTES)
    : null;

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

  const tiles = VIBE_TILES.filter((tile) => {
    const collectionSlug = tile.href.match(/collection=([\w-]+)/)?.[1];
    return !collectionSlug || populated.has(collectionSlug);
  });

  return (
    <>
      <ContentBlocks page="home" />

      <CanopyHero
        pincode={location?.pincode}
        quickEta={quickEta}
        standardEta={
          zone ? `${zone.standardEtaDaysMin}–${zone.standardEtaDaysMax} days` : null
        }
        catalogueCount={catalogueCount}
        spotlight={spotlight}
      />

      <Reveal>
        <CategoryRail available={stockedCategories} />
      </Reveal>

      {tiles.length > 0 && (
        <Reveal>
          <section className="pn-section pn-container">
            <SectionHeading
              title="Shop by vibe, not by botanical name"
              description="Pick the corner you are trying to fix and we will name the plant."
              action={{ href: "/shop", label: "See everything" }}
            />

            <Stagger className="pn-heading-gap grid auto-rows-[minmax(10.5rem,auto)] grid-cols-2 gap-4 sm:grid-cols-4 md:gap-5">
              {tiles.map((tile) => (
                // Grid placement belongs on the grid item. On the inner link
                // the feature tile never spanned and the fifth tile wrapped
                // onto a row of its own.
                <StaggerItem
                  key={tile.href}
                  className={tile.feature ? "col-span-2 sm:row-span-2" : undefined}
                >
                  <Link
                    href={tile.href}
                    className={`group pn-panel pn-lift relative flex h-full flex-col justify-end overflow-hidden p-5 md:p-6 ${TILE_TONES[tile.tone]}`}
                  >
                    {tile.feature ? (
                      <>
                        <span className="absolute inset-x-3 top-3 bottom-28 overflow-hidden rounded-card md:bottom-32">
                          <ImagePlaceholder
                            tone="dark"
                            label="Collection photo"
                            hint="A calm bedroom corner with low-light plants"
                          />
                        </span>
                        <NatureAccent
                          name="peace-lily-potted"
                          width={150}
                          className="pn-leaf-sway-slow right-4 bottom-4 z-10 hidden h-auto transition-transform duration-500 group-hover:-translate-y-1 sm:block md:w-44"
                        />
                      </>
                    ) : (
                      <LeafMark className="absolute top-5 left-5 size-5 opacity-40 transition-transform duration-300 group-hover:rotate-12 md:top-6 md:left-6" />
                    )}
                    <p className="pn-eyebrow relative opacity-70">{tile.eyebrow}</p>
                    <p className="pn-editorial relative mt-2 text-xl leading-tight font-semibold md:text-2xl">
                      {tile.title}
                    </p>
                    <span className="relative mt-3 inline-flex items-center gap-1 text-xs font-medium opacity-80">
                      Browse
                      <ArrowRight
                        className="size-3.5 transition-transform duration-300 group-hover:translate-x-1"
                        aria-hidden
                      />
                    </span>
                  </Link>
                </StaggerItem>
              ))}
            </Stagger>
          </section>
        </Reveal>
      )}

      <Reveal>
        <CuratedCollections
          tiles={collectionTiles}
          title="Curated collections"
          action={{ href: "/shop", label: "View All" }}
        />
      </Reveal>

      {QUICK_COMMERCE_ENABLED && (
        <Reveal>
          <QuickSection
            pincode={location?.pincode}
            zoneName={zone?.name ?? null}
            quickEta={quickEta}
            quickEnabledHere={Boolean(zone?.quickEnabled)}
            operatingHours={zone?.operatingHours ?? null}
            products={quickReady}
            ratings={ratings}
          />
        </Reveal>
      )}

      {beginnerPicks.data.length > 0 && (
        <Reveal>
          <section className="pn-section pn-container">
            <SectionHeading
              title="No thoughts, just leaves"
              description="Every one of these survives a fortnight of neglect and a north-facing window."
              action={{
                href: "/shop?collection=beginner-picks",
                label: "All beginner picks",
              }}
            />
            <Stagger className="pn-heading-gap grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-5">
              {beginnerPicks.data.map((product) => (
                <StaggerItem key={product.id}>
                  <ProductCard
                    product={product}
                    quickAvailable={quickReadyIds.has(product.id)}
                    rating={ratings[product.id]}
                  />
                </StaggerItem>
              ))}
            </Stagger>
          </section>
        </Reveal>
      )}

      <Reveal>
        <FounderNote />
      </Reveal>

      <Reveal>
        <QuizBand />
      </Reveal>

      <Reveal>
        <CareGuideCards
          action={{
            href: "/services/diagnosis",
            label: "Something already going wrong? Ask Dr. Green",
          }}
        />
      </Reveal>

      <Reveal>
        <SizeGuide />
      </Reveal>

      <Reveal>
        <Trust />
      </Reveal>
    </>
  );
}

function QuickSection({
  pincode,
  zoneName,
  quickEta,
  quickEnabledHere,
  operatingHours,
  products,
  ratings,
}: {
  pincode?: string;
  zoneName: string | null;
  quickEta: string | null;
  quickEnabledHere: boolean;
  operatingHours: string | null;
  products: (React.ComponentProps<typeof ProductCard>["product"] & {
    id: string;
  })[];
  ratings: Record<string, { average: number; count: number }>;
}) {
  return (
    <section className="pn-section relative isolate overflow-x-clip pn-canopy-haze">
      <div className="pn-container">
        <SectionHeading
          eyebrow="Quick delivery"
          title="Aaj hi chahiye? Ho jayega."
          description={
            quickEta
              ? `Ready in ${quickEta}. Stocked in ${zoneName ?? "your zone"} and packed at the nursery when you order.`
              : "Quick delivery runs from our own nursery, so what is available depends on where you are."
          }
          action={
            products.length > 0
              ? { href: "/shop?commerceMode=QUICK", label: "Shop Quick" }
              : undefined
          }
        />

        {products.length > 0 ? (
          <Stagger className="pn-heading-gap grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-5">
            {products.slice(0, 4).map((product) => (
              <StaggerItem key={product.slug}>
                <ProductCard
                  product={product}
                  quickAvailable
                  rating={ratings[product.id]}
                />
              </StaggerItem>
            ))}
          </Stagger>
        ) : (
          <div className="pn-card pn-heading-gap flex max-w-xl flex-col items-start gap-4 p-6 md:p-7">
            <IconChip tone="sage">
              <IconPottedPlant className="size-7" />
            </IconChip>
            {!pincode ? (
              <>
                <p className="max-w-md text-sm">
                  Quick delivery runs from our own nursery, so what is available
                  depends on where you are.
                </p>
                <LocationPicker />
              </>
            ) : !quickEnabledHere ? (
              <p className="max-w-md text-sm">
                Quick delivery does not reach {pincode} yet. Standard delivery
                does — everything in the shop ships to you.
              </p>
            ) : !quickEta ? (
              <p className="max-w-md text-sm">
                Quick delivery is closed right now. It runs {operatingHours} and
                picks up again then.
              </p>
            ) : (
              <p className="max-w-md text-sm">
                Nothing is in local stock for {pincode} at the moment. Standard
                delivery still covers the full shop.
              </p>
            )}
            <Button variant="outline" size="lg" asChild>
              <Link href="/shop">Browse everything</Link>
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}

const TRUST = [
  {
    icon: IconPottedPlant,
    tone: "sage",
    title: "Packed by hand",
    body: "Everything is wrapped at the nursery in Hazaribagh, not pulled off a warehouse shelf.",
  },
  {
    icon: IconParcelLeaf,
    tone: "gold",
    title: "Arrives sad? We sort it",
    body: "Open the order, send photos, and we will sort out a replacement or a refund.",
  },
  {
    icon: IconHandSprout,
    tone: "sage",
    title: "We remind, you water",
    body: "Add a plant to My Plants and it tracks when that one is next due a drink.",
  },
] as const;

function Trust() {
  return (
    <section className="pn-section pn-container relative isolate overflow-x-clip">
      <NatureAccent
        name="snake-plant-potted"
        width={150}
        className="-top-6 right-0 -z-10 hidden opacity-70 lg:block"
      />
      <SectionHeading title="Order ke baad kya hota hai" />

      <ul className="pn-heading-gap grid gap-4 md:grid-cols-3 md:gap-5">
        {TRUST.map(({ icon: Icon, tone, title, body }) => (
          <li key={title} className="pn-card pn-lift group p-6 md:p-7">
            <IconChip tone={tone} className="transition-transform duration-300 group-hover:-translate-y-1 group-hover:rotate-3">
              <Icon className="size-7" />
            </IconChip>
            <h3 className="pn-card-title mt-5">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {body}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
