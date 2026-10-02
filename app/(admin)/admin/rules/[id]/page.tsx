export const dynamic = "force-dynamic"

import { notFound } from "next/navigation"
import { getRuleById, getRuleApprovalState, getRuleFormOptions } from "@/lib/actions/rules"
import { auth } from "@/lib/auth"
import { RuleApprovalPanel } from "@/components/admin/rules/rule-approval-panel"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { RuleEditForm } from "@/components/admin/rules/rule-edit-form"
import { toDatetimeLocal } from "@/lib/datetime"
import { PageHeader } from "@/components/admin/page-header"
import { StatusPill } from "@/components/admin/status-pill"
import type { RuleAction, ConditionGroup } from "@/lib/commerce/types"

function formatLogDate(date: Date | string) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(date))
}

const LOG_ACTION_COLORS: Record<string, string> = {
  CREATED: "bg-pn-success-tint text-pn-success-ink",
  UPDATED: "bg-pn-info-tint text-pn-info-ink",
  PUBLISHED: "bg-pn-success-tint text-pn-success-ink",
  PAUSED: "bg-pn-warning-tint text-pn-warning-ink",
  ARCHIVED: "bg-pn-danger-tint text-pn-danger-ink",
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
    commerceMode: rule.commerceMode ?? undefined,
    visibility: rule.visibility,
    conditions: (rule.conditions ?? { operator: "AND", rules: [] }) as unknown as ConditionGroup,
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
    <div className="space-y-6">
      <PageHeader
        title={rule.name}
        description={`Version ${rule.version} · last updated ${formatLogDate(rule.updatedAt)}`}
        actions={<StatusPill status={rule.status} />}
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

      {/* Audit Log */}
      {rule.auditLogs && rule.auditLogs.length > 0 && (
        <>
          <Separator />
          <Card>
            <CardHeader>
              <CardTitle>Audit Log</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {rule.auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between rounded-md border px-3 py-2"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${LOG_ACTION_COLORS[log.action] ?? "bg-muted text-muted-foreground"}`}
                      >
                        {log.action}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        by {log.actor}
                      </span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {formatLogDate(log.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
