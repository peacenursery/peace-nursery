export const dynamic = "force-dynamic"

import { notFound } from "next/navigation"
import { getRuleById, getRuleApprovalState } from "@/lib/actions/rules"
import { auth } from "@/lib/auth"
import { RuleApprovalPanel } from "@/components/admin/rules/rule-approval-panel"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { RuleEditForm, toDatetimeLocal } from "@/components/admin/rules/rule-edit-form"
import type { RuleAction, ConditionGroup } from "@/lib/commerce/types"

function formatLogDate(date: Date | string) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(date))
}

const LOG_ACTION_COLORS: Record<string, string> = {
  CREATED: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  UPDATED: "bg-blue-500/10 text-blue-700 dark:text-blue-400",
  PUBLISHED: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  PAUSED: "bg-yellow-500/10 text-yellow-700 dark:text-yellow-400",
  ARCHIVED: "bg-red-500/10 text-red-700 dark:text-red-400",
}

export default async function EditRulePage(
  props: { params: Promise<{ id: string }> }
) {
  const { id } = await props.params

  const rule = await getRuleById(id)
  if (!rule) notFound()

  const [approval, session] = await Promise.all([
    getRuleApprovalState(id),
    auth(),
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
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold">{rule.name}</h2>
          <p className="text-sm text-muted-foreground">
            Version {rule.version} &middot; Last updated{" "}
            {formatLogDate(rule.updatedAt)}
          </p>
        </div>
        <Badge
          className={
            rule.status === "ACTIVE"
              ? "bg-emerald-500/10 text-emerald-700"
              : rule.status === "PAUSED"
                ? "bg-yellow-500/10 text-yellow-700"
                : ""
          }
        >
          {rule.status}
        </Badge>
      </div>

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

      <RuleEditForm mode="edit" ruleId={rule.id} initialData={initialData} />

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
