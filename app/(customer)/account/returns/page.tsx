export const dynamic = "force-dynamic";

import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getUserReturnRequests } from "@/lib/actions/returns";
import { Button } from "@/components/ui/button";
import { PriceDisplay } from "@/components/customer/price-display";
import { PrivateImageGallery } from "@/components/customer/private-image-gallery";
import { LeafMark } from "@/components/shared/leaf-mark";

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
  { label: string; detail: string; className: string }
> = {
  PENDING: {
    label: "With us",
    detail: "We are looking at it. You will get a message when we decide.",
    className: "bg-pn-warning-tint text-pn-warning-ink",
  },
  APPROVED: {
    label: "Approved",
    detail: "Agreed. We will be in touch about collection or replacement.",
    className: "bg-pn-success-tint text-pn-success-ink",
  },
  REJECTED: {
    label: "Declined",
    detail: "We could not agree this one. Reply on the order if that seems wrong.",
    className: "bg-pn-danger-tint text-pn-danger-ink",
  },
  COMPLETED: {
    label: "Settled",
    detail: "Done — replaced or refunded.",
    className: "bg-pn-success-tint text-pn-success-ink",
  },
};

const TYPE_LABELS: Record<string, string> = {
  RETURN: "Return",
  REPLACEMENT: "Replacement",
  REFUND: "Refund",
};

export default async function ReturnsPage() {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const requests = await getUserReturnRequests();

  return (
    <div className="max-w-3xl">
      <p className="pn-eyebrow text-pn-green-700">Returns</p>
      <h1 className="mt-3">Anything that went wrong</h1>

      {requests.length === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-3xl border border-dashed border-border py-16 text-center">
          <LeafMark className="size-10 text-pn-sage-400" strokeWidth={1.25} />
          <p className="mt-4 text-lg">Nothing raised</p>
          <p className="mt-1 max-w-xs text-sm text-muted-foreground">
            If a plant turns up unhappy, open the order it came in and tell us
            there.
          </p>
          <Button variant="outline" size="lg" className="mt-6" asChild>
            <Link href="/account/orders">Your orders</Link>
          </Button>
        </div>
      ) : (
        <ul className="mt-8 space-y-3">
          {requests.map((req) => {
            const state = STATE[req.status] ?? STATE.PENDING;

            return (
              <li
                key={req.id}
                className="rounded-2xl bg-pn-ivory p-5 ring-1 ring-foreground/8"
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
                      Raised {req.createdAt.toLocaleDateString("en-IN")}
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
                  <span
                    className={`inline-flex shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${state.className}`}
                  >
                    {state.label}
                  </span>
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
    </div>
  );
}
