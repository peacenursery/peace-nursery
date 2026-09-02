"use client"

import { RuleEditForm } from "@/components/admin/rules/rule-edit-form"

export default function NewRulePage() {
  return (
    <div className="space-y-6">
      <h2 className="font-display text-2xl font-bold">Create Rule</h2>
      <RuleEditForm mode="create" />
    </div>
  )
}
