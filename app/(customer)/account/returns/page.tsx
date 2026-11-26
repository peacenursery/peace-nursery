export const dynamic = "force-dynamic";

import Link from "next/link";
import { EmptyState } from "@/components/customer/empty-state";
import { IllustrationParcel } from "@/components/shared/illustrations";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getUserReturnRequests } from "@/lib/actions/returns";
import { ACCOUNT_ITEMS_PER_PAGE } from "@/lib/constants";
import { pageSlice } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/shared/status-pill";
import { PriceDisplay } from "@/components/customer/price-display";
import { PrivateImageGallery } from "@/components/customer/private-image-gallery";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Returns" };

/**
 * `getUserReturnRequests` existed with no caller, so a customer could raise a
 * return, get a decision made on it in the admin, and never once be told.
 *
 * Every state is written out rather than shown as a colour, and the wording
 * says what happens next rather than naming the enum.
 */
const STATE: Record<
  string,
  { label: string; detail: string }
> = {
  PENDING: {
    label: "With us",
    detail: "We are looking at it. You will get a message when we decide.",
  },
  APPROVED: {
    label: "Approved",
    detail: "Agreed. We will be in touch about collection or replacement.",
  },
  REJECTED: {
    label: "Declined",
    detail: "We could not agree this one. Reply on the order if that seems wrong.",
  },
  COMPLETED: {
    label: "Settled",
    detail: "Done — replaced or refunded.",
  },
};

const TYPE_LABELS: Record<string, string> = {
  RETURN: "Return",
  REPLACEMENT: "Replacement",
  REFUND: "Refund",
};

export default async function ReturnsPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const search = await props.searchParams;
  const at = pageSlice(search.page, ACCOUNT_ITEMS_PER_PAGE);
  const [requests, total] = await Promise.all([
    getUserReturnRequests(at.page),
    prisma.returnRequest.count({ where: { order: { userId: session.user.id } } }),
  ]);

  return (
    <div>
      <h1>Anything that went wrong</h1>

      {total === 0 ? (
        <EmptyState
          className="mt-8"
          variant="outline"
          icon={<IllustrationParcel className="size-20" />}
          title="Nothing raised"
          body="If a plant turns up unhappy, open the order it came in and tell us there."
          action={{ href: "/account/orders", label: "Your orders" }}
        />
      ) : (
        <ul className="mt-8 space-y-3">
          {requests.map((req) => {
            const state = STATE[req.status] ?? STATE.PENDING;

            return (
              <li
                key={req.id}
                className="pn-card p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {TYPE_LABELS[req.type] ?? req.type} ·{" "}
                      <span className="font-mono text-sm">
                        {req.order?.orderNumber ?? "—"}
                      </span>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Raised {formatDate(req.createdAt)}
                      {req.order && (
                        <>
                          {" · "}
                          <PriceDisplay
                            price={Number(req.order.total)}
                            className="text-sm"
                          />
                        </>
                      )}
                    </p>
                  </div>
                  <StatusPill status={req.status} label={state.label} className="shrink-0" />
                </div>

                <p className="mt-3 text-sm">{state.detail}</p>

                <p className="mt-3 text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">
                    What you told us:
                  </span>{" "}
                  {req.reason}
                </p>

                {req.images.length > 0 && (
                  <div className="mt-3">
                    <PrivateImageGallery
                      keys={req.images}
                      alt="Photo you sent with this request"
                      size={64}
                    />
                  </div>
                )}

                {req.order && (
                  <Button variant="outline" size="lg" className="mt-4" asChild>
                    <Link href="/account/orders">
                      See the order
                      <span className="sr-only">
                        {" "}
                        {req.order.orderNumber}
                      </span>
                    </Link>
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {total > 0 && (
        <AdminPagination page={at.page} totalPages={at.pages(total)} total={total} pathname="/account/returns" searchParams={search} noun={["complaint", "complaints"]} />
      )}
    </div>
  );
}
