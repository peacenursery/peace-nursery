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
import { LeafMark, LeafRule } from "@/components/shared/leaf-mark";
import { NatureAccent } from "@/components/shared/nature-accent";
import {
  IconChip,
  IconDeliveryTruck,
  IconHandSprout,
  IconParcelLeaf,
  IconPottedPlant,
  IconQuickBolt,
} from "@/components/shared/icons";
import { getProducts } from "@/lib/actions/products";
import { getRatingsForProducts } from "@/lib/actions/reviews";
import { getCollections } from "@/lib/actions/collections";
import { getCategories } from "@/lib/actions/categories";
import { resolveCustomerLocation, resolveServiceZone } from "@/lib/location";
import {
  isWithinOperatingHours,
  resolveQuickBadgeAvailability,
} from "@/lib/delivery-availability";
import { QUICK_ETA_DEFAULT_MINUTES, formatQuickEta } from "@/lib/constants";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

/**
 * The bento tiles. Collections are curated by hand in the admin, which at ten
 * products beats any rule; the two category tiles round the grid out so it
 * reads as a shop rather than three lists.
 *
 * Every tile links somewhere that resolves. Nothing here is an editorial or
 * community surface — those have no content and are off the plan.
 */
const VIBE_TILES = [
  {
    href: "/shop?collection=bedroom-plants",
    eyebrow: "For the bedroom",
    title: "Quiet, leafy, low light",
    span: "sm:col-span-2 sm:row-span-2",
    tone: "pine",
  },
  {
    href: "/shop?collection=beginner-picks",
    eyebrow: "First plant",
    title: "Hard to kill",
    span: "",
    tone: "sage",
  },
  {
    href: "/shop?collection=under-500",
    eyebrow: "Under ₹500",
    title: "Small spend, big change",
    span: "",
    tone: "gold",
  },
  {
    href: "/shop?category=pots-planters",
    eyebrow: "Pots & planters",
    title: "Give it a good home",
    span: "",
    tone: "cream",
  },
  {
    href: "/shop?category=plant-care",
    eyebrow: "Plant care",
    title: "Soil, feed, first aid",
    span: "",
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
  const location = await resolveCustomerLocation();
  const zone = location
    ? await resolveServiceZone(location.pincode, location.lat, location.lng)
    : null;

  const [collections, quickCandidates, beginnerPicks] = await Promise.all([
    getCollections(),
    getProducts({
      commerceMode: "QUICK",
      status: "PUBLISHED",
      limit: 8,
      sort: "name",
      order: "asc",
    }),
    getProducts({
      collection: "beginner-picks",
      status: "PUBLISHED",
      limit: 4,
      sort: "name",
      order: "asc",
    }),
  ]);

  const quickReadyIds = await resolveQuickBadgeAvailability(
    quickCandidates.data,
    zone
  );
  const quickReady = quickCandidates.data.filter((p) => quickReadyIds.has(p.id));

  // One aggregate for both grids — the same product can appear in each, and
  // a Set keeps it from being asked for twice.
  const ratings = await getRatingsForProducts([
    ...new Set([
      ...quickReady.map((p) => p.id),
      ...beginnerPicks.data.map((p) => p.id),
    ]),
  ]);

  const quickOpen =
    Boolean(zone?.quickEnabled) &&
    isWithinOperatingHours(zone?.operatingHours ?? null);
  const quickEta = quickOpen
    ? formatQuickEta(zone?.quickEtaMinutes ?? QUICK_ETA_DEFAULT_MINUTES)
    : null;

  // A collection with nothing in it is a dead end, so it is not offered.
  const populated = new Set(
    collections.filter((c) => c._count.products > 0).map((c) => c.slug)
  );

  // Same rule for the category rail: a tile only renders when the category
  // behind it actually holds published products. `getCategories` returns the
  // top level with children nested, and every tile in the rail names a child
  // ("indoor-plants" sits under "plants"), so the tree is flattened first —
  // reading only the top level would hide every tile the rail actually has.
  // Only the top level carries `_count`, so a child's stock is inferred from
  // its parent holding any: a nested category with no products of its own
  // still resolves to a non-empty grid through the parent's filter.
  const stockedCategories = new Set(
    (await getCategories()).flatMap((parent) =>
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
  // Curated collections, as tiles. Only the ones with products in them, and
  // the category image is used when the collection has none of its own.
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
      {/* Announcements sit above the hero, bands below it. Nothing renders
          at all when there are no active blocks. */}
      <ContentBlocks page="home" />

      <Hero
        pincode={location?.pincode}
        quickEta={quickEta}
        standardEta={
          zone ? `${zone.standardEtaDaysMin}–${zone.standardEtaDaysMax} days` : null
        }
      />

      {/* Nine drawings read as nine different errands. Nine photographs of
          nine plants all read as "plant" (Guide §23). */}
      <CategoryRail available={stockedCategories} />

      {tiles.length > 0 && (
        <section className="pn-section pn-container relative isolate overflow-hidden">
          <NatureAccent
            name="fern-frond"
            width={150}
            className="top-6 right-0 -z-10 hidden opacity-45 lg:block"
          />
          <SectionHeading
            title="Shop by vibe, not by botanical name"
            description="Pick the corner you are trying to fix and we will name the plant."
            action={{ href: "/shop", label: "See everything" }}
          />

          <div className="pn-heading-gap grid auto-rows-[minmax(9.5rem,auto)] grid-cols-2 gap-4 sm:grid-cols-4 md:gap-5">
            {tiles.map((tile) => (
              <Link
                key={tile.href}
                href={tile.href}
                className={`group pn-panel relative flex flex-col justify-end overflow-hidden p-5 transition-transform duration-300 hover:-translate-y-1 md:p-6 ${tile.span} ${TILE_TONES[tile.tone]}`}
              >
                {/* One marigold sun per section, rising behind the largest
                    tile — the logo's own device, not a floating blob. */}
                {tile.tone === "pine" && (
                  <span
                    aria-hidden
                    className="pn-sun -top-16 -right-10 size-40 opacity-90 md:size-52"
                  />
                )}
                <LeafMark className="absolute top-5 left-5 size-5 opacity-40 md:top-6 md:left-6" />
                <p className="pn-eyebrow relative opacity-70">{tile.eyebrow}</p>
                <p className="pn-editorial relative mt-2 text-xl leading-tight font-semibold md:text-2xl">
                  {tile.title}
                </p>
                <span className="relative mt-3 inline-flex items-center gap-1 text-xs font-medium opacity-80">
                  Browse
                  <ArrowRight
                    className="size-3.5 transition-transform group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Collections the admin actually curated, as photography-led tiles.
          The bento above is browsing by mood; this is browsing by aisle. */}
      <CuratedCollections
        tiles={collectionTiles}
        title="Curated collections"
        action={{ href: "/shop", label: "View All" }}
      />

      <QuickSection
        pincode={location?.pincode}
        zoneName={zone?.name ?? null}
        quickEta={quickEta}
        quickEnabledHere={Boolean(zone?.quickEnabled)}
        operatingHours={zone?.operatingHours ?? null}
        products={quickReady}
        ratings={ratings}
      />

      {beginnerPicks.data.length > 0 && (
        <section className="pn-section pn-container relative isolate overflow-hidden">
          <NatureAccent
            name="monstera-cluster"
            width={220}
            className="-top-10 -right-16 -z-10 hidden opacity-40 md:block"
          />
          <SectionHeading
            title="No thoughts, just leaves"
            description="Every one of these survives a fortnight of neglect and a north-facing window."
            action={{
              href: "/shop?collection=beginner-picks",
              label: "All beginner picks",
            }}
          />
          <div className="pn-heading-gap grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-5">
            {beginnerPicks.data.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                quickAvailable={quickReadyIds.has(product.id)}
                rating={ratings[product.id]}
              />
            ))}
          </div>
        </section>
      )}

      <FounderNote />

      <QuizBand />

      <CareGuideCards action={{ href: "/services/diagnosis", label: "Something already going wrong? Ask Dr. Green" }} />

      <SizeGuide />

      <Trust />
    </>
  );
}

function Hero({
  pincode,
  quickEta,
  standardEta,
}: {
  pincode?: string;
  quickEta: string | null;
  standardEta: string | null;
}) {
  return (
    <section className="pn-section pn-container relative isolate grid items-center gap-12 overflow-hidden md:grid-cols-[1.05fr_0.95fr] md:gap-16">
      {/* One photographic hero-accent, bled off the bottom-left corner behind
          the copy (nature/README — hero-accent). The phone gets nothing here;
          the column is already full. */}
      <NatureAccent
        name="bird-of-paradise-leaves"
        width={340}
        priority
        className="-bottom-14 -left-24 -z-10 hidden opacity-95 md:block lg:-left-16"
      />
      <div>
        {/* The accent rule opens the page in place of the tracked-caps label
            that used to sit here. "Plants · Decor · Greener spaces" was three
            nouns joined by middle dots — a shape that says nothing a visitor
            could not see, in the one spot where the brand gets to speak
            first. */}
        <span
          className="pn-accent-rule pn-rise"
          aria-hidden
          style={{ "--pn-delay": "0ms" } as React.CSSProperties}
        />

        <h1
          className="pn-display pn-rise mt-6"
          style={{ "--pn-delay": "60ms" } as React.CSSProperties}
        >
          POV: your corner is begging for a plant.
        </h1>

        <p
          className="pn-lede pn-rise mt-6 text-lg"
          style={{ "--pn-delay": "120ms" } as React.CSSProperties}
        >
          Grown in Hazaribagh. Plants, pots and the small things that make a
          room feel lived in.
        </p>

        <div
          className="pn-rise mt-9 flex flex-wrap items-center gap-3"
          style={{ "--pn-delay": "180ms" } as React.CSSProperties}
        >
          <Button size="lg" asChild>
            <Link href="/shop">
              Browse the shop
              <ArrowRight data-icon="inline-end" />
            </Link>
          </Button>

          {quickEta && (
            <Button variant="outline" size="lg" asChild>
              <Link href="/shop?commerceMode=QUICK">
                <IconQuickBolt data-icon="inline-start" className="size-5" />
                Aaj hi chahiye
              </Link>
            </Button>
          )}
        </div>

        {/* The delivery promise, stated only where it is known. */}
        <div
          className="pn-rise mt-9 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-muted-foreground"
          style={{ "--pn-delay": "240ms" } as React.CSSProperties}
        >
          {pincode ? (
            <>
              {quickEta && (
                <span className="inline-flex items-center gap-2">
                  <IconQuickBolt className="size-5" />
                  Quick delivery {quickEta} to {pincode}
                </span>
              )}
              {standardEta && (
                <span className="inline-flex items-center gap-2">
                  <IconDeliveryTruck className="size-5" />
                  Standard {standardEta}
                </span>
              )}
            </>
          ) : (
            <span className="inline-flex items-center gap-2">
              <LocationPicker />
              to see delivery times near you
            </span>
          )}
        </div>
      </div>

      {/* The signature: an arch, with the sun rising behind it. There is no
          catalogue photography yet, so this frame carries type and colour
          rather than pretending to be a picture. */}
      <div className="relative mx-auto w-full max-w-sm md:max-w-none">
        <span
          aria-hidden
          className="pn-sun top-2 right-6 size-32 md:top-0 md:right-12 md:size-44"
        />
        {/* A single monstera leaf slipping out from behind the arch's top-left
            shoulder, so the frame looks planted rather than pasted on. */}
        <NatureAccent
          name="monstera-leaf"
          width={150}
          className="-top-10 -left-10 -z-10 hidden opacity-90 md:block"
        />
        <div className="pn-band-pine pn-arch relative flex aspect-4/5 flex-col items-center justify-center gap-6 px-8 text-center">
          <LeafMark className="size-12 text-pn-sage-300" strokeWidth={1.25} />
          <p className="pn-editorial text-3xl leading-tight text-pn-cream md:text-4xl">
            Build your space with nature.
          </p>
          <LeafRule className="w-24 text-pn-sage-300" />
          <p className="text-sm text-muted-foreground">
            A working nursery in Hazaribagh, Jharkhand
          </p>
        </div>
      </div>
    </section>
  );
}

/**
 * Quick commerce, told honestly in four states: ready and open, on but closed,
 * not offered at this pincode, and pincode unknown. Collapsing those into one
 * "Unavailable" is exactly what the availability model exists to prevent.
 */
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
    <section className="pn-section relative isolate overflow-hidden bg-pn-sage-100">
      {/* The band grows out of the ground: grass sat on its bottom edge, a
          eucalyptus sprig off the top-right (nature/README — base + accent). */}
      <NatureAccent
        name="grass-patch"
        width={460}
        className="-bottom-2 left-1/2 -z-10 hidden -translate-x-1/2 opacity-70 md:block"
      />
      <NatureAccent
        name="eucalyptus-branch-round-leaves"
        width={190}
        className="-top-8 right-4 -z-10 hidden opacity-60 lg:block"
      />
      <div className="pn-container">
        <SectionHeading
          eyebrow="Quick delivery"
          // The headline carries the voice; the line under it carries the
          // promise, in plain words with a real ETA in it (Guide §40 — an
          // delivery estimate is never the joke).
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
          <div className="pn-heading-gap grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-5">
            {products.slice(0, 4).map((product) => (
              <ProductCard
                key={product.slug}
                product={product}
                quickAvailable
                rating={ratings[product.id]}
              />
            ))}
          </div>
        ) : (
          // Capped, not full-bleed. At container width this card was two
          // lines of text and a button floating in a metre of empty ivory.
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

/**
 * Trust sits at the point of decision rather than in the footer. Each claim
 * here is one the business can actually keep — no ratings, no order counts,
 * nothing derived from a database that has no orders in it.
 */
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
    <section className="pn-section pn-container relative isolate overflow-hidden">
      <NatureAccent
        name="snake-plant-potted"
        width={130}
        className="-top-4 right-2 -z-10 hidden opacity-45 lg:block"
      />
      {/* No eyebrow. "No small print" was a mood, not a facet, and the title
          already says what the section is. */}
      <SectionHeading title="Order ke baad kya hota hai" />

      <ul className="pn-heading-gap grid gap-4 md:grid-cols-3 md:gap-5">
        {TRUST.map(({ icon: Icon, tone, title, body }) => (
          <li key={title} className="pn-card p-6 md:p-7">
            <IconChip tone={tone}>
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
