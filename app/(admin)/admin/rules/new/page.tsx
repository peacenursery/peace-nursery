export const dynamic = "force-dynamic"

import { RuleEditForm } from "@/components/admin/rules/rule-edit-form"
import { PageHeader } from "@/components/admin/page-header"
import { getRuleFormOptions } from "@/lib/actions/rules"

export default async function NewRulePage() {
  const options = await getRuleFormOptions()

  return (
    <>
      <PageHeader back={{ href: "/admin/rules", label: "Rules" }} title="New rule" />
      <RuleEditForm mode="create" options={options} />
    </>
  )
}
