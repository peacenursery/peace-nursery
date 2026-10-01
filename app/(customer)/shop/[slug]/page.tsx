export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import Link from "next/link";
import { IconPlantHouse, IconQuickBolt } from "@/components/shared/icons";
import { StatusBadges } from "@/components/customer/status-badges";
import { getPlanterOffers } from "@/lib/planters";
import { getProductBySlug } from "@/lib/actions/products";
import { ProductActions } from "@/components/customer/product-actions";
import { ProductGallery } from "@/components/customer/product-gallery";
import { CareChips } from "@/components/customer/care-chips";
import {
  ProductCarePanel,
  WateringTestCard,
} from "@/components/customer/product-care-panel";
import { ProductSpecs } from "@/components/customer/product-specs";
import { ProductFaqs, parseFaqs, type Faq } from "@/components/customer/product-faqs";
import { ProductReviews } from "@/components/customer/product-reviews";
import { BuyingReasons } from "@/components/customer/buying-reasons";
import { PincodeChecker } from "@/components/customer/pincode-checker";
import { StarRating } from "@/components/customer/star-rating";
import { RecentlyViewed } from "@/components/customer/recently-viewed";
import { TrackRecentlyViewed } from "@/components/customer/track-recently-viewed";
import { Reveal } from "@/components/customer/reveal";
import { auth } from "@/lib/auth";
import { resolveCustomerLocation } from "@/lib/location";
import { getProductRating } from "@/lib/actions/reviews";
import { isInWishlist } from "@/lib/actions/wishlist";
import { prisma } from "@/lib/prisma";
import { SITE_URL, QUICK_COMMERCE_ENABLED } from "@/lib/constants";

export async function generateMetadata(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const product = await getProductBySlug(slug);

  // notFound() here rather than in the page body, because this route has a
  // loading.tsx: that wraps the page in a Suspense boundary, so by the time the
  // page component runs the response has already begun streaming with a 200 and
  // the status can no longer be changed. The result was a soft 404 — the
  // not-found UI rendered, but search engines were told the page was fine and
  // indexed dead products as live ones. generateMetadata runs before the shell
  // is sent, so the status is still ours to set.
  if (!product) notFound();

  const title = product.seoTitle || product.name;
  const description =
    product.seoDescription || product.shortDescription || undefined;
  const primary = product.media.find((m) => m.isPrimary) ?? product.media[0];

  return {
    title,
    description,
    alternates: { canonical: `/shop/${product.slug}` },
    openGraph: {
      type: "website",
      title,
      description,
      url: `/shop/${product.slug}`,
      images: primary ? [{ url: primary.url, alt: primary.alt ?? product.name }] : undefined,
    },
  };
}

/**
 * Product structured data.
 *
 * The price here MUST be the same number the page renders — a mismatch
 * between structured data and the visible price is a Google Merchant policy
 * violation, not a cosmetic bug. So it reads the same active-variant list the
 * page itself uses rather than re-deriving a price from anywhere else.
 */
function ProductJsonLd({
  product,
  price,
  inStock,
  rating,
}: {
  product: NonNullable<Awaited<ReturnType<typeof getProductBySlug>>>;
  price: number | null;
  inStock: boolean;
  rating: { average: number; count: number };
}) {
  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.seoDescription || product.shortDescription || undefined,
    image: product.media.map((m) => m.url),
    sku: product.variants.find((v) => v.isActive)?.sku,
    url: `${SITE_URL}/shop/${product.slug}`,
  };

  if (price !== null) {
    jsonLd.offers = {
      "@type": "Offer",
      price: price.toFixed(2),
      priceCurrency: "INR",
      availability: inStock
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
      url: `${SITE_URL}/shop/${product.slug}`,
    };
  }

  // Only claim a rating when one genuinely exists — Google rejects
  // aggregateRating with a zero count, and inventing one is a policy problem.
  if (rating.count > 0) {
    jsonLd.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: rating.average.toFixed(1),
      reviewCount: rating.count,
    };
  }

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
    />
  );
}

/**
 * FAQPage structured data.
 *
 * Only emitted when the product genuinely has FAQs — Google penalises an
 * empty or fabricated FAQPage, and until now every product had `faqs: []`, so
 * this had nothing to describe. The text is the same text the page renders;
 * a mismatch between the two is what the rich-results policy is about.
 */
function FaqJsonLd({ faqs }: { faqs: Faq[] }) {
  if (faqs.length === 0) return null;

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqs.map((faq) => ({
            "@type": "Question",
            name: faq.question,
            acceptedAnswer: { "@type": "Answer", text: faq.answer },
          })),
        }),
      }}
    />
  );
}

export default async function ProductPage(
  props: { params: Promise<{ slug: string }> }
) {
  const { slug } = await props.params;
  const product = await getProductBySlug(slug);

  if (!product) notFound();

  // Structured-data inputs. The cheapest ACTIVE variant is what a shopper can
  // actually buy, so that is the price advertised to search engines.
  const activeVariants = product.variants.filter((v) => v.isActive);
  const cheapest = activeVariants.reduce<(typeof activeVariants)[number] | null>(
    (lowest, v) => (lowest === null || Number(v.price) < Number(lowest.price) ? v : lowest),
    null
  );
  const isPlant = product.productType?.slug === "plant";
  // Location joins the batch rather than preceding it: for a signed-in visitor
  // with no location cookie it falls back to a default-address query, which
  // used to sit in front of everything else as a round trip of its own.
  const [location, session, rating, stockRows, inWishlist, planters] = await Promise.all([
    resolveCustomerLocation(),
    auth(),
    getProductRating(product.id),
    prisma.inventory.groupBy({
      by: ["variantId"],
      where: { variantId: { in: activeVariants.map((v) => v.id) } },
      _sum: { available: true },
      _min: { lowStockThreshold: true },
    }),
    isInWishlist(product.id),
    isPlant ? getPlanterOffers() : Promise.resolve([]),
  ]);

  const stock = Object.fromEntries(
    stockRows.map((row) => [
      row.variantId,
      {
        available: row._sum.available ?? 0,
        threshold: row._min.lowStockThreshold ?? 0,
      },
    ])
  );
  const stockTotal = stockRows.reduce((sum, row) => sum + (row._sum.available ?? 0), 0);

  const primaryCategory = product.categories.find((c) => c.isPrimary)
    ?? product.categories[0];

  const faqs = parseFaqs(product.faqs);

  // The reasons band reuses the second photograph when there is one, so it
  // does not repeat the image already sitting in the sticky gallery.
  const reasonsImage = product.media[1] ?? product.media[0] ?? null;

  return (
    <>
      <section className="py-6 md:py-10">
        <ProductJsonLd
          product={product}
          price={cheapest ? Number(cheapest.price) : null}
          inStock={stockTotal > 0}
          rating={rating}
        />
        <FaqJsonLd faqs={faqs} />

        <div className="pn-container">
          <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
            <ol className="flex flex-wrap items-center gap-1.5">
              <li>
                <Link href="/shop" className="hover:text-foreground">
                  Shop
                </Link>
              </li>
              {primaryCategory && (
                <>
                  <li aria-hidden>·</li>
                  <li>
                    <Link
                      href={`/shop?category=${primaryCategory.category.slug}`}
                      className="hover:text-foreground"
                    >
                      {primaryCategory.category.name}
                    </Link>
                  </li>
                </>
              )}
              <li aria-hidden>·</li>
              <li aria-current="page" className="text-foreground">
                {product.name}
              </li>
            </ol>
          </nav>

          {/* The gallery is sticky and the detail column scrolls past it. Once
              the column runs out, `items-start` lets the whole page take over
              the scroll — which is why the sticky element is the left column
              itself and not an inner wrapper. */}
          <div className="mt-6 grid grid-cols-1 items-start gap-10 md:grid-cols-2 md:gap-14">
            <div className="md:sticky md:top-24">
              <ProductGallery media={product.media} productName={product.name} />
            </div>

            <div className="space-y-8 pb-24 md:pb-0">
              <div>
                <StatusBadges product={product} className="mb-3 gap-2" />

                <h1>{product.name}</h1>

                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
                  {rating.count > 0 && (
                    <a href="#reviews" className="flex items-center gap-2 hover:underline">
                      <StarRating value={Math.round(rating.average)} size="sm" />
                      <span className="font-semibold">
                        {rating.average.toFixed(1)}
                      </span>
                      <span className="text-muted-foreground">
                        ({rating.count} {rating.count === 1 ? "review" : "reviews"})
                      </span>
                    </a>
                  )}
                  {rating.count > 0 && (
                    <span aria-hidden className="h-4 w-px bg-border" />
                  )}
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <IconPlantHouse className="size-5 text-pn-green-700" />
                    {isPlant
                      ? "Grown at our nursery in Hazaribagh"
                      : "Sold by our nursery in Hazaribagh"}
                  </span>
                </div>

                {product.shortDescription && (
                  <p className="mt-3 text-lg text-muted-foreground">
                    {product.shortDescription}
                  </p>
                )}

                {QUICK_COMMERCE_ENABLED && product.quickEnabled && (
                  <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                    <IconQuickBolt className="size-5" />
                    Available on Quick
                  </p>
                )}
              </div>

              <ProductActions
                productId={product.id}
                productName={product.name}
                inWishlist={inWishlist}
                // Pots differ from one another by silhouette and nothing
                // else, which a row of text pills cannot show (Guide §23).
                variantStyle={
                  product.productType?.slug === "pot" ? "planter" : "size"
                }
                isPlant={isPlant}
                planters={planters}
                stock={stock}
                variants={activeVariants.map((v) => ({
                  id: v.id,
                  name: v.name,
                  price: Number(v.price),
                  comparePrice: v.comparePrice ? Number(v.comparePrice) : null,
                  sku: v.sku,
                }))}
              />

              {/* Light / Water / Soil / Pets, straight under the buy panel:
                  these are the doubts a plant buyer has before paying (will
                  it live here, will it hurt the cat). Renders nothing for a
                  pot or a bag of soil. */}
              <div className="-mt-4">
                <CareChips product={product} />
              </div>

              <PincodeChecker
                productId={product.id}
                initialPincode={location?.pincode}
              />

              <ProductCarePanel product={product} />

              <WateringTestCard />

              {product.description && (
                <section>
                  <h2 className="text-base font-semibold">About this plant</h2>
                  <p className="mt-3 pn-prose text-sm whitespace-pre-line text-muted-foreground">
                    {product.description}
                  </p>
                </section>
              )}

              {product.careGuide && (
                <section>
                  <h2 className="text-base font-semibold">Full care guide</h2>
                  <p className="mt-3 pn-prose text-sm whitespace-pre-line text-muted-foreground">
                    {product.careGuide}
                  </p>
                </section>
              )}

              <ProductSpecs product={product} />
            </div>
          </div>
        </div>
      </section>

      <Reveal>
        <BuyingReasons
          reasons={product.buyingReasons}
          productName={product.name}
          image={reasonsImage}
        />
      </Reveal>

      <Reveal>
        <ProductReviews
          productId={product.id}
          productName={product.name}
          productImage={product.media[0] ?? null}
          reviews={product.reviews ?? []}
          rating={rating}
          signedIn={Boolean(session?.user)}
        />
      </Reveal>

      <Reveal>
        <ProductFaqs faqs={faqs} />
      </Reveal>

      <Reveal className="pn-container pb-16">
        <TrackRecentlyViewed slug={product.slug} />
        <RecentlyViewed />
      </Reveal>
    </>
  );
}
