export const dynamic = "force-dynamic";

import Link from "next/link";
import { EntityPeek } from "@/components/shared/entity-peek";
import { Thumb } from "@/components/admin/detail-blocks";
import { prisma } from "@/lib/prisma";
import { can, requireAdminOrRedirect } from "@/lib/auth-guard";
import { listingMargins } from "@/lib/viability";
import { ADMIN_ITEMS_PER_PAGE, MIN_CONTRIBUTION_MARGIN_RUPEES } from "@/lib/constants";
import { pageSlice } from "@/lib/validation";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { Notice, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { Button } from "@/components/ui/button";
import { ReviewDecision } from "@/components/admin/review-decision";
import { formatDate } from "@/lib/utils";

type AreaPayload = {
  name: string;
  pincodes: string[];
  radiusKm?: number | null;
  etaDaysMin: number;
  etaDaysMax: number;
};
type ProductPayload = { name: string; shortDescription?: string | null; images?: string[] };

/**
 * Everything outlets have submitted that waits on the platform
 * (docs/MARKETPLACE_PLAN.md §10). Each section shows only to a role that
 * can decide it.
 */
export default async function ApprovalsPage(props: PageProps<"/admin/approvals">) {
  await requireAdminOrRedirect();
  const searchParams = (await props.searchParams) ?? {};
  const [canPublish, canOutlet] = await Promise.all([can("product", "publish"), can("outlet", "update")]);

  // Each queue pages on its own: ?appsPage=, ?productsPage=, ?listingsPage=, ?requestsPage=.
  const at = {
    apps: pageSlice(searchParams.appsPage, ADMIN_ITEMS_PER_PAGE),
    products: pageSlice(searchParams.productsPage, ADMIN_ITEMS_PER_PAGE),
    listings: pageSlice(searchParams.listingsPage, ADMIN_ITEMS_PER_PAGE),
    requests: pageSlice(searchParams.requestsPage, ADMIN_ITEMS_PER_PAGE),
  };
  const appsWhere = { status: "APPLIED" };
  const productsWhere = { kind: "OUTLET", status: "PENDING_REVIEW" };
  const listingsWhere = { listingStatus: "PENDING" };
  const requestsWhere = {
    status: "PENDING",
    kind: {
      in: [...(canOutlet ? ["SERVICE_AREA"] : []), ...(canPublish ? ["OUTLET_PRODUCT_EDIT"] : [])],
    },
  };

  const [applications, products, listings, requests, appsTotal, productsTotal, listingsTotal, requestsTotal] = await Promise.all([
    canOutlet
      ? prisma.outlet.findMany({
          where: appsWhere,
          select: { id: true, name: true, city: true, pincode: true, phone: true, createdAt: true },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          skip: at.apps.skip,
          take: at.apps.take,
        })
      : [],
    canPublish
      ? prisma.product.findMany({
          where: productsWhere,
          include: {
            ownerOutlet: { select: { name: true } },
            variants: { select: { name: true, price: true } },
            media: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } },
          },
          orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
          skip: at.products.skip,
          take: at.products.take,
        })
      : [],
    canPublish
      ? prisma.inventory.findMany({
          where: listingsWhere,
          include: {
            outlet: { select: { name: true } },
            variant: {
              select: {
                id: true,
                name: true,
                heightMinCm: true,
                heightMaxCm: true,
                product: {
                  select: { id: true, name: true, media: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } } },
                },
              },
            },
          },
          orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
          skip: at.listings.skip,
          take: at.listings.take,
        })
      : [],
    prisma.changeRequest.findMany({
      where: requestsWhere,
      include: { outlet: { select: { name: true } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: at.requests.skip,
      take: at.requests.take,
    }),
    canOutlet ? prisma.outlet.count({ where: appsWhere }) : 0,
    canPublish ? prisma.product.count({ where: productsWhere }) : 0,
    canPublish ? prisma.inventory.count({ where: listingsWhere }) : 0,
    prisma.changeRequest.count({ where: requestsWhere }),
  ]);

  const margins = await Promise.all(
    listings.map((l) => listingMargins(l.variant.id, Number(l.supplyPrice ?? 0)))
  );
  const editedProducts = await prisma.product.findMany({
    where: { id: { in: requests.filter((r) => r.targetId).map((r) => r.targetId!) } },
    select: { id: true, name: true },
  });
  const productName = new Map(editedProducts.map((p) => [p.id, p.name]));

  return (
    <>
      <PageHeader
        title="Approvals"
        description="What outlets have submitted, waiting on a decision. The outlet is told either way."
      />

      {/* What's waiting at a glance; each tile jumps to its list. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {canOutlet && <StatTile label="Nursery applications" value={appsTotal} href="#applications" tone={appsTotal ? "warning" : "default"} />}
        {canPublish && <StatTile label="New outlet products" value={productsTotal} href="#products" tone={productsTotal ? "warning" : "default"} />}
        {canPublish && <StatTile label="Partner listings" value={listingsTotal} href="#listings" tone={listingsTotal ? "warning" : "default"} />}
        <StatTile label="Outlet requests" value={requestsTotal} href="#requests" tone={requestsTotal ? "warning" : "default"} />
      </div>
      {appsTotal + productsTotal + listingsTotal + requestsTotal === 0 && (
        <Notice tone="success">All caught up: nothing is waiting on a decision.</Notice>
      )}

      {canOutlet && (
        <section id="applications" className="scroll-mt-20">
        <Panel
          title={`Nursery applications (${appsTotal})`}
          description="Visit, check the plants and paperwork, then set the outlet Active and give it a delivery area."
          bodyClassName="p-0"
        >
          {applications.length === 0 ? (
            <p className="px-5 py-4 text-sm text-muted-foreground">Nothing waiting.</p>
          ) : (
            <ul className="divide-y">
              {applications.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                  <div>
                    <EntityPeek kind="outlet" id={o.id} href={`/admin/outlets/${o.id}`} className="font-medium hover:underline">
                      {o.name}
                    </EntityPeek>
                    <p className="text-sm text-muted-foreground">
                      {o.city} {o.pincode}
                      {o.phone ? ` · ${o.phone}` : ""} · applied {formatDate(o.createdAt)}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/admin/outlets/${o.id}`}>
                      Review<span className="sr-only"> {o.name}</span>
                    </Link>
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <AdminPagination
            page={at.apps.page}
            totalPages={at.apps.pages(appsTotal)}
            total={appsTotal}
            pathname="/admin/approvals"
            searchParams={searchParams}
            param="appsPage"
            noun={["application", "applications"]}
          />
        </Panel>
        </section>
      )}

      {canPublish && (
        <section id="products" className="scroll-mt-20">
        <Panel title={`New outlet products (${productsTotal})`} bodyClassName="p-0">
          {products.length === 0 ? (
            <p className="px-5 py-4 text-sm text-muted-foreground">Nothing waiting.</p>
          ) : (
            <ul className="divide-y">
              {products.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                  <div className="flex min-w-0 items-center gap-3">
                    {p.media[0] && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.media[0].url} alt="" className="size-14 rounded-md object-cover" />
                    )}
                    <div className="min-w-0">
                      <EntityPeek kind="product" id={p.id} href={`/admin/products/${p.id}`} className="font-medium hover:underline">
                        {p.name}
                      </EntityPeek>
                      <p className="text-sm text-muted-foreground">
                        {p.ownerOutlet?.name} ·{" "}
                        {p.variants.map((v) => `${v.name} ₹${Number(v.price)}`).join(", ")}
                      </p>
                    </div>
                  </div>
                  <ReviewDecision kind="product" id={p.id} />
                </li>
              ))}
            </ul>
          )}
          <AdminPagination
            page={at.products.page}
            totalPages={at.products.pages(productsTotal)}
            total={productsTotal}
            pathname="/admin/approvals"
            searchParams={searchParams}
            param="productsPage"
            noun={["product", "products"]}
          />
        </Panel>
        </section>
      )}

      {canPublish && (
        <section id="listings" className="scroll-mt-20">
        <Panel
          title={`Partner listings (${listingsTotal})`}
          description={`Check the plant fits its size band and we keep at least ₹${MIN_CONTRIBUTION_MARGIN_RUPEES} a unit after the supply price and gateway fee.`}
          bodyClassName="p-0"
        >
          {listings.length === 0 ? (
            <p className="px-5 py-4 text-sm text-muted-foreground">Nothing waiting.</p>
          ) : (
            <ul className="divide-y">
              {listings.map((l, i) => {
                const v = l.variant;
                const banded = v.heightMinCm !== null && v.heightMaxCm !== null;
                const fits =
                  banded && l.actualHeightCm !== null
                    ? l.actualHeightCm >= v.heightMinCm! && l.actualHeightCm <= v.heightMaxCm!
                    : null;
                return (
                  <li key={l.id} className="space-y-3 px-5 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="flex min-w-0 items-start gap-3">
                        <Thumb src={v.product.media[0]?.url} />
                        <div className="min-w-0">
                          <p className="font-medium">
                            <EntityPeek kind="product" id={v.product.id} href={`/admin/products/${v.product.id}`} className="hover:underline">
                              {v.product.name}
                            </EntityPeek>{" "}
                            — {v.name}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            <EntityPeek kind="outlet" id={l.outletId} href={`/admin/outlets/${l.outletId}`} className="hover:underline">
                              {l.outlet.name}
                            </EntityPeek>{" "}
                            · supply ₹{Number(l.supplyPrice ?? 0)} · {l.available} in stock
                          </p>
                          {banded && (
                            <p className="mt-1 flex items-center gap-2 text-sm">
                              Declared {l.actualHeightCm ?? "—"} cm, band {v.heightMinCm}–{v.heightMaxCm} cm
                              {fits !== null && (
                                <StatusPill
                                  status={fits ? "APPROVED" : "REJECTED"}
                                  label={fits ? "Fits" : "Outside the band"}
                                />
                              )}
                            </p>
                          )}
                        </div>
                      </div>
                      <ReviewDecision kind="listing" id={l.id} />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {margins[i].map((m) => (
                        <StatusPill
                          key={m.market}
                          status={m.viable ? "APPROVED" : "REJECTED"}
                          label={`${m.market} ₹${m.price}: keeps ₹${m.margin}`}
                        />
                      ))}
                    </div>
                    {l.listingPhotos.length > 0 && (
                      <div className="flex gap-2">
                        {l.listingPhotos.map((url) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img key={url} src={url} alt="" className="size-20 rounded-md object-cover" />
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <AdminPagination
            page={at.listings.page}
            totalPages={at.listings.pages(listingsTotal)}
            total={listingsTotal}
            pathname="/admin/approvals"
            searchParams={searchParams}
            param="listingsPage"
            noun={["listing", "listings"]}
          />
        </Panel>
        </section>
      )}

      <section id="requests" className="scroll-mt-20">
      <Panel title={`Outlet requests (${requestsTotal})`} bodyClassName="p-0">
        {requests.length === 0 ? (
          <p className="px-5 py-4 text-sm text-muted-foreground">Nothing waiting.</p>
        ) : (
          <ul className="divide-y">
            {requests.map((r) => {
              const summary =
                r.kind === "SERVICE_AREA"
                  ? (() => {
                      const a = r.payload as AreaPayload;
                      return `${r.targetId ? "Change area" : "New area"} “${a.name}” — ${
                        a.pincodes.length ? a.pincodes.join(", ") : "no pincodes"
                      }${a.radiusKm ? `, within ${a.radiusKm} km` : ""}, ${a.etaDaysMin}–${a.etaDaysMax} days`;
                    })()
                  : (() => {
                      const p = r.payload as ProductPayload;
                      return `Edit “${productName.get(r.targetId ?? "") ?? "product"}” → “${p.name}”${
                        p.shortDescription ? `: ${p.shortDescription}` : ""
                      }`;
                    })();
              return (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                  <div>
                    <EntityPeek kind="outlet" id={r.outletId} href={`/admin/outlets/${r.outletId}`} className="font-medium hover:underline">
                      {r.outlet.name}
                    </EntityPeek>
                    <p className="text-sm text-muted-foreground">{summary}</p>
                  </div>
                  <ReviewDecision kind="request" id={r.id} />
                </li>
              );
            })}
          </ul>
        )}
        <AdminPagination
          page={at.requests.page}
          totalPages={at.requests.pages(requestsTotal)}
          total={requestsTotal}
          pathname="/admin/approvals"
          searchParams={searchParams}
          param="requestsPage"
          noun={["request", "requests"]}
        />
      </Panel>
      </section>
    </>
  );
}
