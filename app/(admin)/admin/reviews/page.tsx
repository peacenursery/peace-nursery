export const dynamic = "force-dynamic";

import { getPendingReviews } from "@/lib/actions/reviews";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ReviewActions } from "@/components/admin/review-actions";
import { PrivateImageGallery } from "@/components/customer/private-image-gallery";
import { Star } from "lucide-react";

function StarRating({ rating }: { rating: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          key={i}
          className={`h-3.5 w-3.5 ${
            i < rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/30"
          }`}
        />
      ))}
    </div>
  );
}

export default async function ReviewsPage(
  props: PageProps<"/admin/reviews">
) {
  const searchParams = await props.searchParams;
  const page = Number(searchParams?.page ?? 1);

  const result = await getPendingReviews(page, 20);

  return (
    <div className="space-y-6">
      <h2 className="font-display text-2xl font-semibold">Review Moderation</h2>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Pending Reviews</CardTitle>
        </CardHeader>
        <CardContent>
          {result.data.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No pending reviews
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Rating</TableHead>
                  <TableHead>Title</TableHead>
                  <TableHead className="max-w-50">Comment</TableHead>
                  <TableHead>Photos</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.data.map((review) => (
                  <TableRow key={review.id}>
                    <TableCell className="text-sm font-medium">
                      {review.product?.name ?? "—"}
                    </TableCell>
                    <TableCell>
                      <div>
                        <p className="text-sm">{review.user?.name ?? "—"}</p>
                        <p className="text-xs text-muted-foreground">
                          {review.user?.email}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <StarRating rating={review.rating} />
                    </TableCell>
                    <TableCell className="text-sm">
                      {review.title ?? "—"}
                    </TableCell>
                    <TableCell className="max-w-50 text-sm text-muted-foreground truncate">
                      {review.comment ?? "—"}
                    </TableCell>
                    {/* A moderator approving a photo review has to see the
                        photos to moderate it. Same treatment as /admin/returns:
                        these are storage keys in the private bucket, signed at
                        view time by PrivateImageGallery. */}
                    <TableCell>
                      {review.images.length > 0 ? (
                        <PrivateImageGallery
                          keys={review.images}
                          alt="Review photo"
                          size={56}
                        />
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {review.createdAt.toLocaleDateString("en-IN")}
                    </TableCell>
                    <TableCell>
                      <ReviewActions reviewId={review.id} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
