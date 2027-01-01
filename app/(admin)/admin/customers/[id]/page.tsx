export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { Bike, Coins, Heart, History, IndianRupee, LayoutList, LifeBuoy, ShoppingBag, Star } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { can, requirePermissionOrRedirect } from "@/lib/auth-guard";
import { idSchema, pageSlice, safeEnum } from "@/lib/validation";
import { getPointsBalance } from "@/lib/loyalty";
import { RIDER_ROLE } from "@/lib/outlet-guard";
import { POINTS_REASON_LABELS, SUPPORT_CHAT_ENABLED, orderStatusLabel } from "@/lib/constants";
import { actorNames, newestFirst, type Activity } from "@/lib/admin/activity";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { EmptyRow, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { ActivityTimeline, DetailTabs, Facts, TextLink, dateTime, inr } from "@/components/admin/detail-blocks";
import { DailyBars } from "@/components/shared/charts";
import { monthlySpend } from "@/lib/order-insights";
import { StatusPill } from "@/components/shared/status-pill";
import { formatDate } from "@/lib/utils";

const ORDERS_PER_PAGE = 10;
const monthName = (month: string) => new Date(`${month}-15T12:00:00+05:30`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const TABS = ["overview", "orders", "reviews", "support", "activity"] as const;

export default async function AdminCustomerPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermissionOrRedirect("user", "read");
  const [{ id }, searchParams] = await Promise.all([props.params, props.searchParams]);
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) notFound();

  const user = await prisma.user.findUnique({
    where: { id: parsed.data },
    select: {
      id: true,
      name: true,
      email: true,
      emailVerified: true,
      loginPhone: true,
      phone: true,
      createdAt: true,
      memberships: { select: { id: true, role: { select: { name: true } }, outlet: { select: { id: true, name: true } } } },
      addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] },
      _count: { select: { orders: true, wishlistItems: true, reviews: true, supportTickets: true } },
    },
  });
  if (!user) notFound();

  const [canSeeOrders, canSeeSupport, canSeeOutlets] = await Promise.all([
    can("order", "read"),
    can("support", "read"),
    can("outlet", "read"),
  ]);
  // A tab the viewer can't see falls back to the overview.
  const allowed = TABS.filter((t) => (t !== "orders" || canSeeOrders) && (t !== "support" || canSeeSupport));
  const tab = safeEnum(searchParams.tab, allowed, "overview");
  const on = (...tabs: Array<(typeof TABS)[number]>) => tabs.includes(tab);
  // The overview shows the latest five orders; the Orders tab pages through all of them.
  const at = tab === "orders" ? pageSlice(searchParams.page, ORDERS_PER_PAGE) : pageSlice(1, 5);
  const mine = { userId: user.id };
  const none = Promise.resolve([] as never[]);

  const [points, spent, complaintCount, orders, recentOrders, events, reviews, complaints, tickets, giftCards, ledger, sessions, rider, months] =
    await Promise.all([
      getPointsBalance(user.id),
      canSeeOrders
        ? prisma.order.aggregate({ where: { ...mine, status: { notIn: ["PENDING", "CANCELLED"] } }, _sum: { total: true } })
        : null,
      canSeeOrders ? prisma.returnRequest.count({ where: { order: mine } }) : 0,
      canSeeOrders && on("overview", "orders")
        ? prisma.order.findMany({
            where: mine,
            orderBy: { createdAt: "desc" },
            skip: at.skip,
            take: at.take,
            select: { id: true, orderNumber: true, status: true, total: true, createdAt: true, _count: { select: { items: true } } },
          })
        : none,
      canSeeOrders && on("activity")
        ? prisma.order.findMany({
            where: mine,
            orderBy: { createdAt: "desc" },
            take: 50,
            select: { id: true, orderNumber: true, total: true, createdAt: true },
          })
        : none,
      canSeeOrders && on("activity")
        ? prisma.orderStatusEvent.findMany({
            where: { order: mine },
            orderBy: { createdAt: "desc" },
            take: 50,
            select: { id: true, status: true, actorId: true, createdAt: true, order: { select: { id: true, orderNumber: true } } },
          })
        : none,
      on("reviews", "activity")
        ? prisma.review.findMany({
            where: mine,
            orderBy: { createdAt: "desc" },
            take: 20,
            select: { id: true, rating: true, title: true, isApproved: true, rejectedAt: true, createdAt: true, product: { select: { id: true, name: true } } },
          })
        : none,
      canSeeOrders && on("reviews", "activity")
        ? prisma.returnRequest.findMany({
            where: { order: mine },
            orderBy: { createdAt: "desc" },
            take: 20,
            select: { id: true, type: true, reason: true, status: true, createdAt: true, order: { select: { id: true, orderNumber: true } } },
          })
        : none,
      canSeeSupport && on("support", "activity")
        ? prisma.supportTicket.findMany({
            where: mine,
            orderBy: { createdAt: "desc" },
            take: 20,
            select: { id: true, subject: true, status: true, createdAt: true, outlet: { select: { name: true } } },
          })
        : none,
      canSeeOrders && on("overview")
        ? prisma.giftCardTransaction.findMany({
            where: mine,
            orderBy: { createdAt: "desc" },
            take: 20,
            select: {
              id: true,
              amount: true,
              reason: true,
              createdAt: true,
              giftCard: { select: { code: true } },
              order: { select: { id: true, orderNumber: true } },
            },
          })
        : none,
      on("activity") ? prisma.pointsLedger.findMany({ where: mine, orderBy: { createdAt: "desc" }, take: 50 }) : none,
      // A session row is made at each sign-in; expired ones are swept, so this is recent sign-ins only.
      on("activity")
        ? prisma.session.findMany({ where: mine, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, createdAt: true } })
        : none,
      prisma.membership.count({ where: { userId: user.id, role: RIDER_ROLE } }),
      canSeeOrders && on("overview") ? monthlySpend(user.id) : none,
    ]);
  const name = await actorNames(events.map((e) => e.actorId));
  const who = user.name ?? user.email ?? "This customer";
  const orderHref = (oid: string) => `/admin/orders/${oid}`;
  const ticketHref = (tid: string) => (SUPPORT_CHAT_ENABLED ? `/admin/support/${tid}` : undefined);
  const self = `/admin/customers/${user.id}`;

  const activity: Activity[] = newestFirst([
    { id: "joined", at: user.createdAt, kind: "signin", who, what: "created an account" },
    ...sessions.map((s) => ({ id: `si-${s.id}`, at: s.createdAt, kind: "signin" as const, who, what: "signed in" })),
    ...recentOrders.map((o) => ({
      id: `o-${o.id}`,
      at: o.createdAt,
      kind: "order" as const,
      who,
      what: `placed ${o.orderNumber} · ${inr(o.total)}`,
      href: orderHref(o.id),
    })),
    ...events.map((e) => ({
      id: `e-${e.id}`,
      at: e.createdAt,
      kind: "status" as const,
      who: e.order.orderNumber,
      what: `moved to ${orderStatusLabel(e.status).toLowerCase()}${e.actorId ? ` by ${name(e.actorId)}` : ""}`,
      href: orderHref(e.order.id),
    })),
    ...reviews.map((r) => ({
      id: `r-${r.id}`,
      at: r.createdAt,
      kind: "review" as const,
      who,
      what: `rated ${r.product.name} ${r.rating} out of 5`,
      href: "/admin/reviews",
    })),
    ...complaints.map((c) => ({
      id: `c-${c.id}`,
      at: c.createdAt,
      kind: "complaint" as const,
      who,
      what: `raised a complaint on ${c.order.orderNumber}: ${c.reason}`,
      href: orderHref(c.order.id),
    })),
    ...tickets.map((t) => ({
      id: `t-${t.id}`,
      at: t.createdAt,
      kind: "ticket" as const,
      who,
      what: `opened a support ticket: ${t.subject}`,
      href: ticketHref(t.id),
    })),
    ...ledger.map((p) => ({
      id: `p-${p.id}`,
      at: p.createdAt,
      kind: "points" as const,
      who,
      what: `${p.delta >= 0 ? "earned" : "used"} ${Math.abs(p.delta)} points · ${(POINTS_REASON_LABELS[p.reason] ?? p.reason).toLowerCase()}`,
    })),
  ]);

  const outletRoles = user.memberships.filter((m) => m.outlet);

  const ordersTable = (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Order</TableHead>
            <TableHead className="text-right">Items</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Placed</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.map((o) => (
            <TableRow key={o.id}>
              <TableCell className="whitespace-nowrap">
                <TextLink href={orderHref(o.id)} mono peek={{ kind: "order", id: o.id }}>
                  {o.orderNumber}
                </TextLink>
              </TableCell>
              <TableCell className="text-right tabular-nums">{o._count.items}</TableCell>
              <TableCell className="text-right whitespace-nowrap tabular-nums">{inr(o.total)}</TableCell>
              <TableCell>
                <StatusPill status={o.status} label={orderStatusLabel(o.status)} />
              </TableCell>
              <TableCell className="text-sm whitespace-nowrap text-muted-foreground">{formatDate(o.createdAt)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );

  return (
    <>
      <PageHeader
        title={user.name ?? "No name given"}
        back={{ href: "/admin/customers", label: "Customers" }}
        description={`Joined ${formatDate(user.createdAt)}${user.email ? ` · ${user.email}` : ""}`}
        actions={
          <>
            {canSeeOrders && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`${self}?tab=orders`}>
                  <ShoppingBag aria-hidden />
                  Orders
                </Link>
              </Button>
            )}
            {rider > 0 && canSeeOutlets && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/admin/riders/${user.id}`}>
                  <Bike aria-hidden />
                  Delivery person profile
                </Link>
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile label="Orders" value={user._count.orders.toLocaleString("en-IN")} icon={<ShoppingBag aria-hidden />} />
        {spent && (
          <StatTile
            label="Spent"
            value={inr(spent._sum.total ?? 0)}
            hint="Paid orders, not cancelled"
            icon={<IndianRupee aria-hidden />}
          />
        )}
        <StatTile label="Peace Points" value={points.toLocaleString("en-IN")} hint="Balance now" icon={<Coins aria-hidden />} />
        <StatTile label="Wishlist" value={user._count.wishlistItems} hint="Saved products" icon={<Heart aria-hidden />} />
      </div>

      <DetailTabs
        active={tab}
        pathname={self}
        searchParams={searchParams}
        tabs={[
          { value: "overview", label: "Overview", icon: LayoutList },
          ...(canSeeOrders ? [{ value: "orders", label: "Orders", icon: ShoppingBag, count: user._count.orders }] : []),
          { value: "reviews", label: "Reviews & complaints", icon: Star, count: user._count.reviews + complaintCount },
          ...(canSeeSupport ? [{ value: "support", label: "Support", icon: LifeBuoy, count: user._count.supportTickets }] : []),
          { value: "activity", label: "Activity", icon: History },
        ]}
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="min-w-0 space-y-4 xl:col-span-2">
          {tab === "overview" && canSeeOrders && (
            <Panel
              title="Latest orders"
              bodyClassName="p-0"
              actions={user._count.orders > orders.length ? <TextLink href={`${self}?tab=orders`}>All {user._count.orders} orders</TextLink> : undefined}
            >
              {orders.length === 0 ? <EmptyRow message="No orders yet" /> : ordersTable}
            </Panel>
          )}

          {tab === "overview" && months.some((m) => m.value > 0) && (
            <Panel title="Spent per month" description="Last 12 months, by the day they ordered. Cancelled orders left out.">
              <DailyBars label="Spent" money points={months} axis={{ per: "month", head: "Month", name: monthName }} />
            </Panel>
          )}

          {tab === "overview" && (
            <Panel title="Addresses" bodyClassName={user.addresses.length ? undefined : "p-0"}>
              {user.addresses.length === 0 ? (
                <EmptyRow message="No saved addresses" />
              ) : (
                <ul className="grid gap-4 text-sm sm:grid-cols-2">
                  {user.addresses.map((a) => (
                    <li key={a.id}>
                      <span className="font-medium">
                        {a.label ?? a.name}
                        {a.isDefault && <span className="font-normal text-muted-foreground"> · default</span>}
                      </span>
                      <span className="block text-muted-foreground">
                        {a.name} · {a.phone}
                        <br />
                        {a.addressLine1}
                        {a.addressLine2 && `, ${a.addressLine2}`}, {a.city}, {a.state} {a.pincode}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}

          {tab === "overview" && canSeeOrders && giftCards.length > 0 && (
            <Panel title="Gift cards used" bodyClassName="p-0">
              <ul className="divide-y text-sm">
                {giftCards.map((g) => (
                  <li key={g.id} className="flex flex-wrap justify-between gap-3 px-5 py-3">
                    <span>
                      Card ending {g.giftCard.code.slice(-4)}
                      {g.order && (
                        <>
                          {" · "}
                          <TextLink href={orderHref(g.order.id)} mono peek={{ kind: "order", id: g.order.id }}>
                            {g.order.orderNumber}
                          </TextLink>
                        </>
                      )}
                      <span className="block text-xs text-muted-foreground">{dateTime(g.createdAt)}</span>
                    </span>
                    <span className="tabular-nums">
                      {Number(g.amount) < 0 ? `${inr(-Number(g.amount))} spent` : `${inr(g.amount)} returned`}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {tab === "orders" && (
            <Panel title="Orders" bodyClassName="p-0">
              {orders.length === 0 ? (
                <EmptyRow message="No orders yet" />
              ) : (
                <>
                  {ordersTable}
                  <AdminPagination
                    page={at.page}
                    totalPages={at.pages(user._count.orders)}
                    total={user._count.orders}
                    pathname={self}
                    searchParams={searchParams}
                    noun={["order", "orders"]}
                  />
                </>
              )}
            </Panel>
          )}

          {tab === "reviews" && canSeeOrders && (
            <Panel title="Complaints" description={complaintCount > 20 ? "The latest 20." : undefined} bodyClassName="p-0">
              {complaints.length === 0 ? (
                <EmptyRow message="No complaints raised" />
              ) : (
                <ul className="divide-y text-sm">
                  {complaints.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
                      <span className="min-w-0">
                        <TextLink href={orderHref(c.order.id)} mono peek={{ kind: "order", id: c.order.id }}>
                          {c.order.orderNumber}
                        </TextLink>
                        <span className="block text-muted-foreground">
                          {c.type === "REFUND" ? "Wants a refund" : "Wants a replacement"} · {c.reason} · {formatDate(c.createdAt)}
                        </span>
                      </span>
                      <StatusPill status={c.status} />
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}

          {tab === "reviews" && (
            <Panel title="Reviews" description={user._count.reviews > 20 ? "The latest 20." : undefined} bodyClassName="p-0">
              {reviews.length === 0 ? (
                <EmptyRow message="No reviews written" />
              ) : (
                <ul className="divide-y text-sm">
                  {reviews.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
                      <span className="min-w-0">
                        <TextLink href={`/admin/products/${r.product.id}`} peek={{ kind: "product", id: r.product.id }}>
                          {r.product.name}
                        </TextLink>
                        <span className="block text-muted-foreground">
                          {r.rating} out of 5{r.title && ` · ${r.title}`} · {formatDate(r.createdAt)}
                        </span>
                      </span>
                      <StatusPill status={r.isApproved ? "APPROVED" : r.rejectedAt ? "REJECTED" : "PENDING"} label={r.isApproved ? "Published" : r.rejectedAt ? "Rejected" : "Waiting"} />
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}

          {tab === "support" && (
            <Panel title="Support tickets" description={user._count.supportTickets > 20 ? "The latest 20." : undefined} bodyClassName="p-0">
              {tickets.length === 0 ? (
                <EmptyRow message="No support tickets" />
              ) : (
                <ul className="divide-y text-sm">
                  {tickets.map((t) => (
                    <li key={t.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
                      <span className="min-w-0">
                        {ticketHref(t.id) ? <TextLink href={ticketHref(t.id)!}>{t.subject}</TextLink> : <span className="font-medium">{t.subject}</span>}
                        <span className="block text-xs text-muted-foreground">
                          {t.outlet ? `For ${t.outlet.name} · ` : ""}
                          {dateTime(t.createdAt)}
                        </span>
                      </span>
                      <StatusPill status={t.status} />
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}

          {tab === "activity" && <ActivityTimeline items={activity} />}
        </div>

        <div className="min-w-0 space-y-4">
          <Panel title="Profile">
            <Facts
              items={[
                ["Email", user.email ? `${user.email}${user.emailVerified ? " · verified" : ""}` : null],
                ["Login phone", user.loginPhone],
                ["Contact phone", user.phone],
                ["Joined", dateTime(user.createdAt)],
                [
                  "Roles",
                  user.memberships.length === 0 ? (
                    "Shopper"
                  ) : (
                    <span className="flex flex-wrap gap-1">
                      {user.memberships.map((m) => (
                        <span key={m.id} className="inline-flex rounded-full bg-pn-neutral-200 px-2 py-0.5 text-xs font-normal text-pn-neutral-700">
                          {m.role.name}
                          {m.outlet ? ` · ${m.outlet.name}` : ""}
                        </span>
                      ))}
                    </span>
                  ),
                ],
                [
                  "Shops",
                  canSeeOutlets && outletRoles.length > 0 ? (
                    <span className="flex flex-col">
                      {[...new Map(outletRoles.map((m) => [m.outlet!.id, m.outlet!])).values()].map((o) => (
                        <TextLink key={o.id} href={`/admin/outlets/${o.id}`} peek={{ kind: "outlet", id: o.id }}>
                          {o.name}
                        </TextLink>
                      ))}
                    </span>
                  ) : null,
                ],
              ]}
            />
          </Panel>
        </div>
      </div>
    </>
  );
}
