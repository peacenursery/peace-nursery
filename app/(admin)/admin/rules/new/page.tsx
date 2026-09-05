"use client"

import { RuleEditForm } from "@/components/admin/rules/rule-edit-form"
import { PageHeader } from "@/components/admin/page-header";

export default function NewRulePage() {
  return (
    <div className="space-y-6">
      <PageHeader title="New rule" />
      <RuleEditForm mode="create" />
    </div>
  )
}
