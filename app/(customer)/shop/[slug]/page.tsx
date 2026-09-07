export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import Link from "next/link";
import { Leaf, PackageCheck, Sprout, Zap } from "lucide-react";
import { getProductBySlug } from "@/lib/actions/products";
import { ProductActions } from "@/components/customer/product-actions";
import { ProductGallery } from "@/components/customer/product-gallery";
import { CareChips } from "@/components/customer/care-chips";
import {
  ProductCarePanel,
  WateringTestCard,
} from "@/components/customer/product-care-panel";
import { ProductSpecs } from "@/components/customer/product-specs";
import { ProductFaqs, parseFaqs } from "@/components/customer/product-faqs";
import { ProductReviews } from "@/components/customer/product-reviews";
import { BuyingReasons } from "@/components/customer/buying-reasons";
import { PincodeChecker } from "@/components/customer/pincode-checker";
import { StarRating } from "@/components/customer/star-rating";
import { RecentlyViewed } from "@/components/customer/recently-viewed";
import { TrackRecentlyViewed } from "@/components/customer/track-recently-viewed";
import { auth } from "@/lib/auth";
import { resolveCustomerLocation } from "@/lib/location";
import { getProductRating } from "@/lib/actions/reviews";
import { isInWishlist } from "@/lib/actions/wishlist";
import { prisma } from "@/lib/prisma";
import { SITE_URL } from "@/lib/constants";

export async function generateMetadata(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const product = await getProductBySlug(slug);
  if (!product) return { title: "Product Not Found" };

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
 * Reassurance at the point of decision rather than in the footer.
 */
const TRUST = [
  { icon: Leaf, label: "Potted at the nursery" },
  { icon: PackageCheck, label: "Damaged on arrival? We sort it" },
  { icon: Sprout, label: "Care reminders in My Plants" },
];

export default async function ProductPage(
  props: { params: Promise<{ slug: string }> }
) {
  const { slug } = await props.params;
  const product = await getProductBySlug(slug);

  if (!product) notFound();

  const location = await resolveCustomerLocation();

  // Structured-data inputs. The cheapest ACTIVE variant is what a shopper can
  // actually buy, so that is the price advertised to search engines.
  const activeVariants = product.variants.filter((v) => v.isActive);
  const cheapest = activeVariants.reduce<(typeof activeVariants)[number] | null>(
    (lowest, v) => (lowest === null || Number(v.price) < Number(lowest.price) ? v : lowest),
    null
  );
  const [session, rating, stockTotal, inWishlist] = await Promise.all([
    auth(),
    getProductRating(product.id),
    prisma.inventory.aggregate({
      where: { variantId: { in: activeVariants.map((v) => v.id) } },
      _sum: { available: true },
    }),
    isInWishlist(product.id),
  ]);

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
          inStock={(stockTotal._sum.available ?? 0) > 0}
          rating={rating}
        />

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
          <div className="mt-6 grid items-start gap-10 md:grid-cols-2 md:gap-14">
            <div className="md:sticky md:top-24">
              <ProductGallery media={product.media} productName={product.name} />
            </div>

            <div className="space-y-8 pb-24 md:pb-0">
              <div>
                {rating.count > 0 && (
                  <p className="flex items-center gap-2 text-sm">
                    <StarRating value={Math.round(rating.average)} size="sm" />
                    <span className="font-medium">
                      {rating.average.toFixed(1)}
                    </span>
                    <span className="text-muted-foreground">
                      ({rating.count} {rating.count === 1 ? "review" : "reviews"})
                    </span>
                  </p>
                )}

                <h1 className="mt-2">{product.name}</h1>

                {product.shortDescription && (
                  <p className="mt-3 text-lg text-muted-foreground">
                    {product.shortDescription}
                  </p>
                )}

                {product.quickEnabled && (
                  <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                    <Zap className="size-4 text-pn-green-700" aria-hidden />
                    Available on Quick
                  </p>
                )}
              </div>

              <ProductActions
                productId={product.id}
                productName={product.name}
                inWishlist={inWishlist}
                variants={product.variants.map((v) => ({
                  id: v.id,
                  name: v.name,
                  price: v.price,
                  comparePrice: v.comparePrice,
                  sku: v.sku,
                }))}
              />

              <ul className="grid gap-2">
                {TRUST.map(({ icon: Icon, label }) => (
                  <li
                    key={label}
                    className="flex items-center gap-2.5 text-sm text-muted-foreground"
                  >
                    <Icon className="size-4 shrink-0 text-pn-green-700" aria-hidden />
                    {label}
                  </li>
                ))}
              </ul>

              <PincodeChecker
                productId={product.id}
                initialPincode={location?.pincode}
              />

              {/* Light / Water / Soil / Pets, from the columns added for them.
                  Renders nothing for a pot or a bag of soil. */}
              <CareChips product={product} />

              <ProductCarePanel product={product} />

              <WateringTestCard />

              {product.description && (
                <section>
                  <h2 className="text-base font-semibold">About this plant</h2>
                  <p className="mt-3 text-sm leading-relaxed whitespace-pre-line text-pn-neutral-700">
                    {product.description}
                  </p>
                </section>
              )}

              {product.careGuide && (
                <section>
                  <h2 className="text-base font-semibold">Full care guide</h2>
                  <p className="mt-3 text-sm leading-relaxed whitespace-pre-line text-pn-neutral-700">
                    {product.careGuide}
                  </p>
                </section>
              )}

              <ProductSpecs product={product} />
            </div>
          </div>
        </div>
      </section>

      <BuyingReasons
        reasons={product.buyingReasons}
        productName={product.name}
        image={reasonsImage}
      />

      <ProductReviews
        productId={product.id}
        reviews={product.reviews ?? []}
        rating={rating}
        signedIn={Boolean(session?.user)}
      />

      <ProductFaqs faqs={faqs} />

      <div className="pn-container pb-16">
        {/* Writes this slug to localStorage. `RecentlyViewed` has always read
            that key and nothing has ever written it. */}
        <TrackRecentlyViewed slug={product.slug} />
        <RecentlyViewed />
      </div>
    </>
  );
}
