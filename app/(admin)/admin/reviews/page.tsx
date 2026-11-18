export const dynamic = "force-dynamic";

import { getPendingReviews } from "@/lib/actions/reviews";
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
import { StarRating } from "@/components/customer/star-rating";
import { PageHeader, Panel, EmptyRow } from "@/components/admin/page-header";
import { formatDate } from "@/lib/utils";
import { AdminPagination } from "@/components/admin/admin-pagination";

export default async function ReviewsPage(props: PageProps<"/admin/reviews">) {
  const searchParams = (await props.searchParams) ?? {};
  const page = Number(searchParams?.page ?? 1);

  const result = await getPendingReviews(page, 20);

  return (
    <>
      <PageHeader
        title="Reviews"
        description="Waiting for moderation. Customers see a review only once it is approved."
      />

      <Panel bodyClassName="p-0">
        {result.data.length === 0 ? (
          <EmptyRow
            message="Nothing waiting"
            hint="Reviews appear here the moment a customer posts one."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead className="hidden md:table-cell">Customer</TableHead>
                    <TableHead>Rating</TableHead>
                    <TableHead>What they wrote</TableHead>
                    <TableHead className="hidden md:table-cell">Photos</TableHead>
                    <TableHead className="hidden md:table-cell">Posted</TableHead>
                    <TableHead>Decision</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.data.map((review) => (
                    <TableRow key={review.id}>
                      <TableCell className="text-sm font-medium">
                        {review.product?.name ?? "—"}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <p className="text-sm">{review.user?.name ?? "—"}</p>
                        <p className="text-xs text-muted-foreground">
                          {review.user?.email}
                        </p>
                      </TableCell>
                      <TableCell>
                        {/* The shared StarRating, not a second copy of it that
                            used Tailwind's amber and no accessible name. */}
                        <StarRating value={review.rating} size="sm" />
                      </TableCell>
                      <TableCell className="max-w-72 text-sm">
                        {review.title && (
                          <p className="font-medium">{review.title}</p>
                        )}
                        <p className="text-muted-foreground">
                          {review.comment ?? "No comment left"}
                        </p>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        {/* A moderator approving a photo review has to see the
                            photos to moderate it. Same treatment as
                            /admin/returns: these are storage keys in the
                            private bucket, signed at view time. */}
                        {review.images.length > 0 ? (
                          <PrivateImageGallery
                            keys={review.images}
                            alt="Review photo"
                            size={56}
                          />
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            None
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="hidden text-sm whitespace-nowrap text-muted-foreground md:table-cell">
                        {formatDate(review.createdAt)}
                      </TableCell>
                      <TableCell>
                        <ReviewActions reviewId={review.id} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <AdminPagination
              page={result.page}
              totalPages={result.totalPages}
              total={result.total}
              pathname="/admin/reviews"
              searchParams={searchParams}
            />
          </>
        )}
      </Panel>
    </>
  );
}
