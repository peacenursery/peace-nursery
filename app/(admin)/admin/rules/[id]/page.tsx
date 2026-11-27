export const dynamic = "force-dynamic"

import Link from "next/link"
import { notFound } from "next/navigation"
import { Button } from "@/components/ui/button"
import { getRuleById, getRuleApprovalState, getRuleFormOptions } from "@/lib/actions/rules"
import { auth } from "@/lib/auth"
import { RuleApprovalPanel } from "@/components/admin/rules/rule-approval-panel"
import { RuleEditForm } from "@/components/admin/rules/rule-edit-form"
import { toDatetimeLocal } from "@/lib/datetime"
import { PageHeader, Panel } from "@/components/admin/page-header"
import { StatusPill } from "@/components/shared/status-pill"
import type { RuleAction, ConditionGroup } from "@/lib/commerce/types"

function formatLogDate(date: Date | string) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(date))
}

export default async function EditRulePage(
  props: { params: Promise<{ id: string }> }
) {
  const { id } = await props.params

  const rule = await getRuleById(id)
  if (!rule) notFound()

  const [approval, session, options] = await Promise.all([
    getRuleApprovalState(id),
    auth(),
    getRuleFormOptions(),
  ])

  const initialData = {
    name: rule.name,
    type: rule.type,
    description: rule.description ?? "",

    visibility: rule.visibility,
    // A simple coupon with no minimum stores {}: fill in the empty group.
    conditions: { operator: "AND", rules: [], ...((rule.conditions ?? {}) as object) } as unknown as ConditionGroup,
    action: (rule.actions ?? { type: "PERCENT_DISCOUNT", value: 0 }) as unknown as RuleAction,
    scopes: rule.scopes.map((s) => ({
      scopeType: s.scopeType,
      scopeId: s.scopeId,
      isExclusion: s.isExclusion,
    })),
    startAt: toDatetimeLocal(rule.startAt),
    endAt: toDatetimeLocal(rule.endAt),
    daysOfWeek: rule.daysOfWeek as string[],
    startTime: rule.startTime ?? "",
    endTime: rule.endTime ?? "",
    priority: rule.priority,
    stackingStrategy: rule.stackingStrategy,
    couponCode: rule.couponCode?.code ?? "",
    usageLimit: rule.usageLimit ?? 0,
    perUserLimit: rule.perUserLimit ?? 0,
    maximumDiscount: rule.maximumDiscount ? Number(rule.maximumDiscount) : 0,
  }

  return (
    <>
      <PageHeader
        back={{ href: "/admin/rules", label: "Rules" }}
        title={rule.name}
        description={`Version ${rule.version} · last updated ${formatLogDate(rule.updatedAt)}`}
        actions={
          <>
            <StatusPill status={rule.status} />
            {/* Shop coupons included: they share Order.couponCode. */}
            {rule.couponCode && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/admin/coupons/${encodeURIComponent(rule.couponCode.code)}`}>Sales</Link>
              </Button>
            )}
          </>
        }
      />

      {approval && session?.user?.id && (
        <RuleApprovalPanel
          ruleId={rule.id}
          highRisk={approval.highRisk}
          hasValidApproval={approval.hasValidApproval}
          staleApproval={approval.staleApproval}
          pendingApproval={approval.pendingApproval}
          currentUserId={session.user.id}
        />
      )}

      <RuleEditForm
        mode="edit"
        ruleId={rule.id}
        initialData={initialData}
        options={options}
      />

      {rule.auditLogs && rule.auditLogs.length > 0 && (
        <Panel title="History" bodyClassName="p-0">
          <ul className="divide-y text-sm">
            {rule.auditLogs.map((log) => (
              <li
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5 py-2.5"
              >
                <span className="flex items-center gap-3">
                  <StatusPill status={log.action} />
                  <span className="text-muted-foreground">by {log.actor}</span>
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatLogDate(log.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  )
}
