export const dynamic = "force-dynamic"

import Link from "next/link"
import { getRules, getRuleStats } from "@/lib/actions/rules"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Plus, FlaskConical } from "lucide-react"
import { SearchInput } from "@/components/admin/search-input"
import { RuleActions } from "@/components/admin/rules/rule-actions"

const TYPE_FILTERS = [
  { label: "All", value: "" },
  { label: "Pricing", value: "PRICE_RULE" },
  { label: "Delivery", value: "DELIVERY_RULE" },
  { label: "Promotion", value: "PROMOTION_RULE" },
  { label: "Coupon", value: "COUPON_RULE" },
]

const STATUS_COLORS: Record<string, string> = {
  ACTIVE: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  DRAFT: "bg-muted text-muted-foreground",
  PAUSED: "bg-yellow-500/10 text-yellow-700 dark:text-yellow-400",
  EXPIRED: "bg-red-500/10 text-red-700 dark:text-red-400",
  SCHEDULED: "bg-blue-500/10 text-blue-700 dark:text-blue-400",
  ARCHIVED: "bg-muted text-muted-foreground line-through",
}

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
  }).format(new Date(date))
}

export default async function RulesPage(
  props: { searchParams: Promise<Record<string, string | string[] | undefined>> }
) {
  const searchParams = await props.searchParams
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

  const activeType = type ?? ""

  function buildFilterUrl(filterType: string) {
    const params = new URLSearchParams()
    if (filterType) params.set("type", filterType)
    if (search) params.set("search", search)
    params.set("page", "1")
    return `/admin/rules?${params.toString()}`
  }

  function buildPageUrl(p: number) {
    const params = new URLSearchParams()
    if (type) params.set("type", type)
    if (search) params.set("search", search)
    params.set("page", String(p))
    return `/admin/rules?${params.toString()}`
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl font-bold">Commerce Rules</h2>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link href="/admin/rules/simulate">
              <FlaskConical /> Simulator
            </Link>
          </Button>
          <Button asChild>
            <Link href="/admin/rules/new">
              <Plus /> Create Rule
            </Link>
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-4">
        <Card>
          <CardContent className="pt-4">
            <p className="text-sm text-muted-foreground">Total Rules</p>
            <p className="text-2xl font-bold">{stats.total}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-sm text-muted-foreground">Active</p>
            <p className="text-2xl font-bold text-emerald-600">{stats.active}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-sm text-muted-foreground">Draft</p>
            <p className="text-2xl font-bold">{stats.draft}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-sm text-muted-foreground">Paused</p>
            <p className="text-2xl font-bold text-yellow-600">{stats.paused}</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-lg border p-0.5">
          {TYPE_FILTERS.map((f) => (
            <Button
              key={f.value}
              variant={activeType === f.value ? "secondary" : "ghost"}
              size="sm"
              asChild
            >
              <Link href={buildFilterUrl(f.value)}>{f.label}</Link>
            </Button>
          ))}
        </div>
        <SearchInput placeholder="Search rules..." />
      </div>

      {/* Table */}
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Mode</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Schedule</TableHead>
              <TableHead>Used / Limit</TableHead>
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
                  </Link>
                  {rule.description && (
                    <p className="text-xs text-muted-foreground truncate max-w-[200px]">
                      {rule.description}
                    </p>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant="outline">{TYPE_LABELS[rule.type] ?? rule.type}</Badge>
                </TableCell>
                <TableCell>
                  <Badge variant="secondary">{rule.commerceMode}</Badge>
                </TableCell>
                <TableCell className="font-mono text-sm">{rule.priority}</TableCell>
                <TableCell>
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[rule.status] ?? ""}`}
                  >
                    {rule.status}
                  </span>
                </TableCell>
                <TableCell className="text-xs">
                  {rule.startAt ? (
                    <span>{formatDate(rule.startAt)}</span>
                  ) : (
                    <span className="text-muted-foreground">Always</span>
                  )}
                </TableCell>
                <TableCell className="font-mono text-sm">
                  {rule.usedCount ?? 0} / {rule.usageLimit ?? "∞"}
                </TableCell>
                <TableCell>
                  <RuleActions ruleId={rule.id} ruleStatus={rule.status} />
                </TableCell>
              </TableRow>
            ))}
            {rules.data.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={8}
                  className="py-8 text-center text-muted-foreground"
                >
                  No rules found
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      {rules.totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            Showing {(rules.page - 1) * rules.limit + 1} to{" "}
            {Math.min(rules.page * rules.limit, rules.total)} of {rules.total} rules
          </p>
          <div className="flex gap-2">
            {rules.page > 1 && (
              <Button variant="outline" size="sm" asChild>
                <Link href={buildPageUrl(rules.page - 1)}>Previous</Link>
              </Button>
            )}
            {rules.page < rules.totalPages && (
              <Button variant="outline" size="sm" asChild>
                <Link href={buildPageUrl(rules.page + 1)}>Next</Link>
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
