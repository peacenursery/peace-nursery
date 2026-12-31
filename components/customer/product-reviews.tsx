import Link from "next/link";
import { BadgeCheck } from "lucide-react";
import { StarRating } from "@/components/customer/star-rating";
import { ReviewDialog } from "@/components/customer/review-dialog";
import { PrivateImageGallery } from "@/components/customer/private-image-gallery";
import { LeafMark } from "@/components/shared/leaf-mark";

type Review = {
  id: string;
  rating: number;
  title: string | null;
  comment: string | null;
  images: string[];
  isVerified: boolean;
  createdAt: Date;
  user: { name: string | null };
};

/** "Jon P." — a surname in full is more than a stranger needs to trust a review. */
function displayName(name: string | null): string {
  const trimmed = name?.trim();
  if (!trimmed) return "Anonymous";

  const [first, ...rest] = trimmed.split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last.charAt(0).toUpperCase()}.` : first;
}

/**
 * Ratings and reviews.
 *
 * The photo strip at the top is every image customers actually attached,
 * pooled — it is the most persuasive thing on the page and it was previously
 * buried one photo at a time inside individual reviews.
 *
 * There is deliberately no "AI summary of what customers say" block. Every
 * word here was written by a person who bought the plant, and a generated
 * paragraph presented alongside real quotes would blur which is which.
 */
export function ProductReviews({
  productId,
  productName,
  productImage,
  reviews,
  rating,
  signedIn,
}: {
  productId: string;
  productName: string;
  productImage?: { url: string; alt?: string | null } | null;
  reviews: Review[];
  rating: { average: number; count: number };
  signedIn: boolean;
}) {
  const photos = reviews.flatMap((review) => review.images).slice(0, 12);

  return (
    <section id="reviews" className="pn-container pn-section scroll-mt-24">
      <div className="mx-auto max-w-3xl">
        <div className="text-center">
          <h2>Ratings &amp; reviews</h2>

          {rating.count > 0 ? (
            <p className="mt-3 flex items-center justify-center gap-2 text-sm">
              <StarRating value={Math.round(rating.average)} size="sm" />
              <span className="font-medium">{rating.average.toFixed(1)}</span>
              <span className="text-muted-foreground">
                ({rating.count} {rating.count === 1 ? "review" : "reviews"})
              </span>
            </p>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">
              No reviews yet — yours would be the first.
            </p>
          )}
        </div>

        {/* `createReview` marks a reviewer verified when they have a delivered
            order, so the form is safe to offer to any signed-in customer. */}
        {/* A dialog, not a disclosure. As a `<details>` this opened an
            eight-field form in the middle of a page someone was reading and
            pushed every existing review two screens down. */}
        <div className="mt-6 flex justify-center">
          {signedIn ? (
            <ReviewDialog
              productId={productId}
              productName={productName}
              productImage={productImage}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              <Link href="/auth/login" className="font-medium text-primary">
                Sign in
              </Link>{" "}
              to leave a review.
            </p>
          )}
        </div>

        {photos.length > 0 && (
          <div className="mt-10">
            <h3 className="sr-only">Photos from customers</h3>
            <PrivateImageGallery
              keys={photos}
              alt="Photo from a customer review"
              size={120}
            />
          </div>
        )}

        {reviews.length > 0 ? (
          <ul className="mt-10 divide-y divide-border border-t border-border">
            {reviews.map((review) => (
              <li key={review.id} className="py-6">
                <StarRating value={review.rating} size="sm" />

                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-sm font-semibold">
                    {displayName(review.user.name)}
                  </span>
                  {review.isVerified && (
                    // Means "we can see a delivered order for this person",
                    // not "we liked the review".
                    <span className="inline-flex items-center gap-1 rounded-full bg-pn-green-50 px-2 py-0.5 text-[0.6875rem] font-medium text-pn-green-700">
                      <BadgeCheck className="size-3" aria-hidden />
                      Verified buyer
                    </span>
                  )}
                  <time
                    dateTime={review.createdAt.toISOString()}
                    className="text-xs text-muted-foreground"
                  >
                    {review.createdAt.toLocaleDateString("en-IN", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                      timeZone: "Asia/Kolkata",
                    })}
                  </time>
                </div>

                {review.title && (
                  <p className="mt-3 text-base font-semibold">{review.title}</p>
                )}
                {review.comment && (
                  <p className="pn-prose mt-1.5 text-sm text-muted-foreground">
                    {review.comment}
                  </p>
                )}

                {review.images.length > 0 && (
                  <div className="mt-3">
                    <PrivateImageGallery
                      keys={review.images}
                      alt={`Photo from ${displayName(review.user.name)}'s review`}
                      size={80}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-10 flex flex-col items-center rounded-panel border border-dashed border-border py-14 text-center">
            <LeafMark className="size-9 text-pn-sage-400" strokeWidth={1.25} />
            <p className="mt-4 text-sm text-muted-foreground">
              Nobody has reviewed this yet. Buy it and you can be the first.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
