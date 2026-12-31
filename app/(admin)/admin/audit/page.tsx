export const dynamic = "force-dynamic";

import Link from "next/link";
import { getAuditLogs } from "@/lib/actions/audit";
import { actorNames, auditChanges, auditKind, auditRecords, describeAudit } from "@/lib/admin/activity";
import { ledgerRange } from "@/lib/finance-report";
import { ActivityTimeline } from "@/components/admin/detail-blocks";
import { AdminPagination, FilterTabs } from "@/components/admin/admin-pagination";
import { PageHeader } from "@/components/admin/page-header";
import { SearchInput } from "@/components/admin/search-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** The chips, and the audit resources behind each. */
const AREAS: Record<string, { label: string; resources: string[] }> = {
  products: {
    label: "Products",
    resources: ["product", "variant", "variant_price", "product_commission", "product_charges", "category", "collection", "listing", "change_request"],
  },
  orders: { label: "Orders", resources: ["order", "delivery", "return", "counter_sale", "cash_collection"] },
  stock: { label: "Stock", resources: ["inventory", "outlet_stock"] },
  shops: {
    label: "Shops and money",
    resources: ["outlet", "service_area", "outlet_delivery_fee", "outlet_cod", "outlet_product_cod", "outlet_auto_accept", "market"],
  },
  team: { label: "Team", resources: ["membership", "outlet_invite"] },
  offers: { label: "Prices and coupons", resources: ["commerce_rule", "giftcard", "market_price"] },
  site: { label: "Website", resources: ["home_page_block", "content", "review"] },
};
const PER_PAGE = 50;

/** Everything staff and shops did across Peace Nursery, day by day. */
export default async function ActivityPage(props: PageProps<"/admin/audit">) {
  const params = (await props.searchParams) ?? {};
  const area = typeof params.area === "string" && Object.hasOwn(AREAS, params.area) ? params.area : undefined;
  const who = typeof params.search === "string" ? params.search.trim().slice(0, 100) : "";
  const range = ledgerRange(params.from, params.to);

  // getAuditLogs checks the permission; everything after it only names what it returned.
  const log = await getAuditLogs({
    page: Number(params.page ?? 1),
    resource: area && AREAS[area].resources,
    actor: who || undefined,
    limit: PER_PAGE,
    start: range.start,
    end: range.end,
  });
  const [name, records] = await Promise.all([actorNames(log.data.map((r) => r.actor)), auditRecords(log.data)]);
  const items = log.data.map((row) => {
    const record = records.get(row.resourceId);
    return {
      id: row.id,
      at: row.createdAt,
      kind: auditKind(row),
      who: name(row.actor),
      what: describeAudit(row, record && `· ${record.label}`),
      href: record?.href,
      changes: auditChanges(row),
    };
  });
  const filtered = !!(area || who || range.from || range.to);

  return (
    <>
      <PageHeader title="Activity" description="What staff and shops did across Peace Nursery. Nobody can edit or delete it." />
      <ActivityTimeline
        title={filtered ? "Matching activity" : "All activity"}
        description="Newest first. Open a row to see the record it changed."
        items={items}
        filter={
          <div className="space-y-4">
            <FilterTabs
              param="area"
              label="Part of the business"
              options={Object.entries(AREAS).map(([value, a]) => ({ value, label: a.label }))}
              active={area}
              pathname="/admin/audit"
              searchParams={params}
            />
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-full sm:w-64">
                <SearchInput placeholder="Name, email or phone" label="Search by who did it" />
              </div>
              <form className="grid w-full grid-cols-2 items-end gap-3 sm:flex sm:w-auto">
                {area && <input type="hidden" name="area" value={area} />}
                {who && <input type="hidden" name="search" value={who} />}
                <div className="space-y-1.5">
                  <Label htmlFor="act-from">From</Label>
                  <Input id="act-from" type="date" name="from" defaultValue={range.from} className="h-11 md:h-9" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="act-to">To</Label>
                  <Input id="act-to" type="date" name="to" defaultValue={range.to} className="h-11 md:h-9" />
                </div>
                <Button type="submit" variant="outline" className="h-11 md:h-9">
                  Show
                </Button>
                {filtered && (
                  <Button variant="ghost" asChild className="h-11 md:h-9">
                    <Link href="/admin/audit">Clear</Link>
                  </Button>
                )}
              </form>
            </div>
          </div>
        }
        footer={
          <AdminPagination page={log.page} totalPages={log.totalPages} total={log.total} pathname="/admin/audit" searchParams={params} noun={["entry", "entries"]} />
        }
      />
    </>
  );
}
