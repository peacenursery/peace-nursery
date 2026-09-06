export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { Droplets, Leaf, PackageCheck, Sprout, Zap } from "lucide-react";
import { getProductBySlug } from "@/lib/actions/products";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ProductActions } from "@/components/customer/product-actions";
import { PincodeChecker } from "@/components/customer/pincode-checker";
import { PrivateImageGallery } from "@/components/customer/private-image-gallery";
import { StarRating } from "@/components/customer/star-rating";
import { ReviewForm } from "@/components/customer/review-form";
import { RecentlyViewed } from "@/components/customer/recently-viewed";
import { TrackRecentlyViewed } from "@/components/customer/track-recently-viewed";
import { LeafMark } from "@/components/shared/leaf-mark";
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

  const primaryImage = product.media.find((m) => m.isPrimary) ?? product.media[0];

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

  return (
    <section className="py-8 md:py-12">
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
          </ol>
        </nav>

        <div className="mt-6 grid gap-10 md:grid-cols-2 md:gap-14">
          {/* Gallery. The arch is the site's image frame everywhere, so a
              product with no photography yet still sits in a deliberate
              shape rather than a grey rectangle labelled "No image". */}
          <div className="md:sticky md:top-32 md:self-start">
            <div className="pn-arch relative aspect-4/5 bg-pn-sage-100">
              {primaryImage ? (
                <Image
                  src={primaryImage.url}
                  alt={primaryImage.alt || product.name}
                  fill
                  className="object-cover"
                  sizes="(max-width: 768px) 100vw, 45vw"
                  priority
                />
              ) : (
                <span className="flex h-full flex-col items-center justify-center gap-3 text-pn-sage-400">
                  <LeafMark className="size-14" strokeWidth={1.25} />
                  <span className="pn-eyebrow text-pn-sage-700">
                    Photography coming
                  </span>
                </span>
              )}
            </div>

            {product.media.length > 1 && (
              <ul className="mt-3 flex gap-2 overflow-x-auto pb-1">
                {product.media.map((m) => (
                  <li
                    key={m.id}
                    className="relative size-20 shrink-0 overflow-hidden rounded-xl ring-1 ring-foreground/10"
                  >
                    <Image
                      src={m.url}
                      alt={m.alt || product.name}
                      fill
                      className="object-cover"
                      sizes="80px"
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Product info */}
          <div className="pb-24 md:pb-0">
            <p className="pn-eyebrow text-pn-green-700">
              {product.productType?.name ?? "Peace Nursery"}
            </p>

            <h1 className="mt-3">{product.name}</h1>

            {product.shortDescription && (
              <p className="mt-3 text-lg text-muted-foreground">
                {product.shortDescription}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              {rating.count > 0 ? (
                <span className="inline-flex items-center gap-2">
                  <StarRating value={Math.round(rating.average)} size="sm" />
                  <span className="text-muted-foreground">
                    {rating.average.toFixed(1)} · {rating.count}{" "}
                    {rating.count === 1 ? "review" : "reviews"}
                  </span>
                </span>
              ) : (
                <span className="text-muted-foreground">
                  No reviews yet — yours would be the first.
                </span>
              )}

              {product.quickEnabled && (
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <Zap className="size-4 text-pn-green-700" aria-hidden />
                  Available on Quick
                </span>
              )}
            </div>

            {/* The one care attribute the data model actually holds. The
                Light / Soil / Pet-safe chips a plant PDP wants need real
                columns; `careGuide` is free prose and must not be parsed. */}
            {product.wateringIntervalDays && (
              <p className="mt-5 inline-flex items-center gap-2 rounded-full bg-pn-sage-100 px-3.5 py-1.5 text-sm">
                <Droplets className="size-4 text-pn-green-700" aria-hidden />
                Water about every {product.wateringIntervalDays} days
              </p>
            )}

            <hr className="my-7 border-border" />

            <ProductActions
              productId={product.id}
              inWishlist={inWishlist}
              variants={product.variants.map((v) => ({
                id: v.id,
                name: v.name,
                price: v.price,
                comparePrice: v.comparePrice,
                sku: v.sku,
              }))}
            />

            <ul className="mt-7 grid gap-2">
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

            <div className="mt-7">
              <PincodeChecker
                productId={product.id}
                initialPincode={location?.pincode}
              />
            </div>

            <Tabs defaultValue="description" className="mt-10">
              <TabsList>
                <TabsTrigger value="description">Description</TabsTrigger>
                <TabsTrigger value="care">Care</TabsTrigger>
                <TabsTrigger value="reviews">
                  Reviews ({product.reviews?.length ?? 0})
                </TabsTrigger>
              </TabsList>

              <TabsContent value="description" className="mt-5 leading-relaxed">
                {product.description ? (
                  <p className="whitespace-pre-line text-sm">
                    {product.description}
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    We have not written this one up yet.
                  </p>
                )}
              </TabsContent>

              <TabsContent value="care" className="mt-5 leading-relaxed">
                {product.careGuide ? (
                  <p className="whitespace-pre-line text-sm">
                    {product.careGuide}
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No care guide for this one — ask us in chat and we will tell
                    you what it needs.
                  </p>
                )}
              </TabsContent>

              <TabsContent value="reviews" className="mt-5">
                {/* `ReviewForm` was built, wired to `createReview`, and
                    rendered by nothing — so no customer could leave a review,
                    while the admin had a moderation queue and the PDP's
                    JSON-LD read an aggregate rating that could never exist.
                    `createReview` marks a reviewer verified when they have a
                    delivered order, so it is safe to offer to any signed-in
                    customer. */}
                {session?.user ? (
                  <details className="mb-6 rounded-2xl bg-pn-ivory p-5 ring-1 ring-foreground/8">
                    <summary className="cursor-pointer text-sm font-medium">
                      Write a review
                    </summary>
                    <div className="mt-4">
                      <ReviewForm productId={product.id} />
                    </div>
                  </details>
                ) : (
                  <p className="mb-6 text-sm text-muted-foreground">
                    <Link href="/auth/login" className="font-medium text-primary">
                      Sign in
                    </Link>{" "}
                    to leave a review.
                  </p>
                )}

                {product.reviews && product.reviews.length > 0 ? (
                  <ul className="space-y-4">
                    {product.reviews.map((review) => (
                      <li
                        key={review.id}
                        className="rounded-2xl bg-pn-ivory p-5 ring-1 ring-foreground/8"
                      >
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="text-sm font-medium">
                            {review.user.name ?? "Anonymous"}
                          </span>
                          <StarRating value={review.rating} size="sm" />
                        </div>
                        {review.comment && (
                          <p className="mt-2 text-sm">{review.comment}</p>
                        )}
                        {review.images.length > 0 && (
                          <div className="mt-3">
                            <PrivateImageGallery
                              keys={review.images}
                              alt={`Photo from ${review.user.name ?? "a customer"}'s review`}
                              size={80}
                            />
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Nobody has reviewed this yet. Buy it and you can be the
                    first.
                  </p>
                )}
              </TabsContent>
            </Tabs>
          </div>
        </div>

        {/* Writes this slug to localStorage. `RecentlyViewed` has always read
            that key and nothing has ever written it. */}
        <TrackRecentlyViewed slug={product.slug} />

        <div className="mt-16">
          <RecentlyViewed />
        </div>
      </div>
    </section>
  );
}
