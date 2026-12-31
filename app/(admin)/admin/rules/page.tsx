export const dynamic = "force-dynamic"

import Link from "next/link"
import { FlaskConical, Plus } from "lucide-react"
import { getRules, getRuleStats } from "@/lib/actions/rules"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { SearchInput } from "@/components/admin/search-input"
import { RuleActions } from "@/components/admin/rules/rule-actions"
import {
  EmptyRow,
  PageHeader,
  Panel,
  StatTile,
} from "@/components/admin/page-header"
import { StatusPill } from "@/components/shared/status-pill"
import {
  AdminPagination,
  FilterTabs,
} from "@/components/admin/admin-pagination"

const TYPE_FILTERS = [
  { label: "Pricing", value: "PRICE_RULE" },
  { label: "Delivery", value: "DELIVERY_RULE" },
  { label: "Promotion", value: "PROMOTION_RULE" },
  { label: "Coupon", value: "COUPON_RULE" },
]

const STATUS_FILTERS = [
  { label: "Active", value: "ACTIVE" },
  { label: "Draft", value: "DRAFT" },
  { label: "Paused", value: "PAUSED" },
  { label: "Scheduled", value: "SCHEDULED" },
  { label: "Expired", value: "EXPIRED" },
  { label: "Archived", value: "ARCHIVED" },
]

const TYPE_LABELS: Record<string, string> = {
  PRICE_RULE: "Pricing",
  DELIVERY_RULE: "Delivery",
  PROMOTION_RULE: "Promotion",
  COUPON_RULE: "Coupon",
}

function formatDate(date: Date | string | null) {
  if (!date) return "—"
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  timeZone: "Asia/Kolkata",
  }).format(new Date(date))
}

export default async function RulesPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const searchParams = (await props.searchParams) ?? {}
  const page = Number(searchParams?.page) || 1
  const search =
    typeof searchParams?.search === "string" ? searchParams.search : undefined
  const type =
    typeof searchParams?.type === "string" ? searchParams.type : undefined
  const status =
    typeof searchParams?.status === "string" ? searchParams.status : undefined

  const [rules, stats] = await Promise.all([
    getRules({ page, search, type, status }),
    getRuleStats(),
  ])

  return (
    <>
      <PageHeader
        title="Pricing rules"
        description="The full rule builder: city prices, delivery fees, promotions and conditional coupons. For a simple discount code, use Coupons & gift cards."
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href="/admin/rules/simulate">
                <FlaskConical data-icon="inline-start" />
                Simulator
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/admin/rules/new">
                <Plus data-icon="inline-start" />
                New rule
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Total" value={stats.total} />
        <StatTile label="Active" value={stats.active} />
        <StatTile label="Draft" value={stats.draft} />
        <StatTile label="Paused" value={stats.paused} />
      </div>

      <Panel bodyClassName="p-0">
        <div className="space-y-3 border-b border-border px-5 py-4">
          <SearchInput placeholder="Search rules…" label="Search rules" />
          {/* Two rows of chips that both start "All" need saying which is which. */}
          <div className="flex items-baseline gap-3">
            <span className="w-12 shrink-0 text-xs text-muted-foreground">Type</span>
          <FilterTabs
            param="type"
            label="Filter by rule type"
            options={TYPE_FILTERS}
            active={type}
            pathname="/admin/rules"
            searchParams={searchParams}
          />
          </div>
          {/* The page already read a `status` param and passed it to
              getRules; there was no way to set it, and the old pagination
              links silently dropped it. */}
          <div className="flex items-baseline gap-3">
            <span className="w-12 shrink-0 text-xs text-muted-foreground">Status</span>
          <FilterTabs
            param="status"
            label="Filter by status"
            options={STATUS_FILTERS}
            active={status}
            pathname="/admin/rules"
            searchParams={searchParams}
          />
          </div>
        </div>

        {rules.data.length === 0 ? (
          <EmptyRow
            message="No rules match that"
            hint="Clear the filters, or create a rule to start pricing, discounting or charging for delivery."
            action={
              <Button size="sm" asChild>
                <Link href="/admin/rules/new">
                  <Plus data-icon="inline-start" />
                  New rule
                </Link>
              </Button>
            }
          />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Priority</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Starts</TableHead>
                  <TableHead className="text-right">Used</TableHead>
                  <TableHead className="w-[50px]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rules.data.map((rule) => (
                  <TableRow key={rule.id}>
                    <TableCell>
                      <Link
                        href={`/admin/rules/${rule.id}`}
                        className="font-medium hover:underline"
                      >
                        {rule.name}
                        {rule.ownerOutlet && (
                          <span className="ml-2 rounded-full bg-pn-sage-100 px-2 py-0.5 text-xs font-medium text-pn-green-700">
                            {rule.ownerOutlet.name}&apos;s coupon, shop-funded
                          </span>
                        )}
                      </Link>
                      {rule.description && (
                        <p className="max-w-[220px] truncate text-xs text-muted-foreground">
                          {rule.description}
                        </p>
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusPill
                        status={rule.type}
                        tone="neutral"
                        label={TYPE_LABELS[rule.type] ?? rule.type}
                      />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {rule.priority}
                    </TableCell>
                    <TableCell>
                      <StatusPill status={rule.status} />
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      {rule.startAt ? (
                        formatDate(rule.startAt)
                      ) : (
                        <span className="text-muted-foreground">Always</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap tabular-nums">
                      {rule.usedCount ?? 0} / {rule.usageLimit ?? "∞"}
                    </TableCell>
                    <TableCell>
                      <RuleActions ruleId={rule.id} ruleStatus={rule.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <AdminPagination
              page={rules.page}
              totalPages={rules.totalPages}
              total={rules.total}
              pathname="/admin/rules"
              searchParams={searchParams}
            />
          </>
        )}
      </Panel>
    </>
  )
}
