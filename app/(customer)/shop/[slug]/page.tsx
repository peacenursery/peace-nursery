export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import Image from "next/image";
import { getProductBySlug } from "@/lib/actions/products";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ProductActions } from "@/components/customer/product-actions";
import { PincodeChecker } from "@/components/customer/pincode-checker";
import { PrivateImageGallery } from "@/components/customer/private-image-gallery";
import { resolveCustomerLocation } from "@/lib/location";
import { getProductRating } from "@/lib/actions/reviews";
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
  const [rating, stockTotal] = await Promise.all([
    getProductRating(product.id),
    prisma.inventory.aggregate({
      where: { variantId: { in: activeVariants.map((v) => v.id) } },
      _sum: { available: true },
    }),
  ]);

  return (
    <section className="py-8">
      <ProductJsonLd
        product={product}
        price={cheapest ? Number(cheapest.price) : null}
        inStock={(stockTotal._sum.available ?? 0) > 0}
        rating={rating}
      />
      <div className="pn-container">
        <div className="grid gap-8 md:grid-cols-2">
          {/* Image gallery */}
          <div>
            <div className="relative aspect-square overflow-hidden rounded-xl bg-muted">
              {primaryImage ? (
                <Image
                  src={primaryImage.url}
                  alt={primaryImage.alt || product.name}
                  fill
                  className="object-cover"
                  sizes="(max-width: 768px) 100vw, 50vw"
                  priority
                />
              ) : (
                <div className="flex h-full items-center justify-center text-muted-foreground">
                  No image available
                </div>
              )}
            </div>
            {product.media.length > 1 && (
              <div className="mt-3 flex gap-2 overflow-x-auto">
                {product.media.map((m) => (
                  <div
                    key={m.id}
                    className="relative size-20 shrink-0 overflow-hidden rounded-lg border"
                  >
                    <Image
                      src={m.url}
                      alt={m.alt || product.name}
                      fill
                      className="object-cover"
                      sizes="80px"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Product info */}
          <div>
            <div className="flex flex-wrap gap-2">
              {product.quickEnabled && (
                <Badge
                  variant="secondary"
                  className="bg-pn-marigold text-pn-charcoal"
                >
                  Quick ⚡
                </Badge>
              )}
              {product.isFeatured && <Badge>Featured</Badge>}
              {product.categories.map((pc) => (
                <Badge key={pc.category.id} variant="outline">
                  {pc.category.name}
                </Badge>
              ))}
            </div>

            <h1 className="font-display mt-3 text-3xl font-semibold md:text-4xl">
              {product.name}
            </h1>

            {product.shortDescription && (
              <p className="mt-2 text-muted-foreground">
                {product.shortDescription}
              </p>
            )}

            <Separator className="my-6" />

            <ProductActions
              variants={product.variants.map((v) => ({
                id: v.id,
                name: v.name,
                price: v.price,
                comparePrice: v.comparePrice,
                sku: v.sku,
              }))}
            />

            <div className="mt-6">
              <PincodeChecker
                productId={product.id}
                initialPincode={location?.pincode}
              />
            </div>

            <Separator className="my-6" />

            <Tabs defaultValue="description">
              <TabsList>
                <TabsTrigger value="description">Description</TabsTrigger>
                <TabsTrigger value="care">Care Guide</TabsTrigger>
                <TabsTrigger value="reviews">
                  Reviews ({product.reviews?.length ?? 0})
                </TabsTrigger>
              </TabsList>

              <TabsContent value="description" className="mt-4 leading-relaxed">
                {product.description ? (
                  <div className="prose prose-sm max-w-none whitespace-pre-line">
                    {product.description}
                  </div>
                ) : (
                  <p className="text-muted-foreground">
                    No description available.
                  </p>
                )}
              </TabsContent>

              <TabsContent value="care" className="mt-4 leading-relaxed">
                {product.careGuide ? (
                  <div className="prose prose-sm max-w-none whitespace-pre-line">
                    {product.careGuide}
                  </div>
                ) : (
                  <p className="text-muted-foreground">
                    No care guide available.
                  </p>
                )}
              </TabsContent>

              <TabsContent value="reviews" className="mt-4">
                {product.reviews && product.reviews.length > 0 ? (
                  <div className="space-y-4">
                    {product.reviews.map((review) => (
                      <div key={review.id} className="rounded-lg border p-4">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">
                            {review.user.name ?? "Anonymous"}
                          </span>
                          <span className="text-sm text-muted-foreground">
                            {"★".repeat(review.rating)}
                            {"☆".repeat(5 - review.rating)}
                          </span>
                        </div>
                        {review.comment && (
                          <p className="mt-1 text-sm">{review.comment}</p>
                        )}
                        {review.images.length > 0 && (
                          <div className="mt-2">
                            <PrivateImageGallery
                              keys={review.images}
                              alt={`Photo from ${review.user.name ?? "a customer"}'s review`}
                              size={80}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-muted-foreground">No reviews yet.</p>
                )}
              </TabsContent>
            </Tabs>
          </div>
        </div>
      </div>
    </section>
  );
}
