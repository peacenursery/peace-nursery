"use client"

import { RulePreview } from "@/components/admin/rules/rule-preview"
import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Panel } from "@/components/admin/page-header"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Separator } from "@/components/ui/separator"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ConditionBuilder } from "@/components/admin/rules/condition-builder"
import { EntitySelect } from "@/components/admin/rules/entity-select"
import { createRule, updateRule, publishRule } from "@/lib/actions/rules"
import type { ConditionGroup, RuleAction } from "@/lib/commerce/types"
import { fromDatetimeLocal } from "@/lib/datetime"
import {
  EMPTY_RULE_FORM_OPTIONS,
  optionsForScopeType,
  type RuleFormOptions,
} from "@/lib/admin/rule-form-options"
import { toast } from "sonner"
import { UnsavedGuard } from "@/components/shared/unsaved-guard"
import { errorText } from "@/lib/user-error"
import { Plus, Save, Rocket, X } from "lucide-react"
import { ButtonSpinner } from "@/components/ui/loaders"

const RULE_TYPES = [
  { value: "PRICE_RULE", label: "Pricing Rule" },
  { value: "DELIVERY_RULE", label: "Delivery Rule" },
  { value: "PROMOTION_RULE", label: "Promotion Rule" },
  { value: "COUPON_RULE", label: "Coupon Rule" },
]


const VISIBILITY_OPTIONS = [
  { value: "VISIBLE", label: "Visible" },
  { value: "HIDDEN", label: "Hidden" },
  { value: "AUTO_APPLIED", label: "Auto Applied" },
  { value: "COUPON_REQUIRED", label: "Coupon Required" },
]

const ACTION_TYPES = [
  { value: "PERCENT_DISCOUNT", label: "Percent Discount" },
  { value: "FLAT_DISCOUNT", label: "Flat Discount" },
  { value: "SET_PRICE", label: "Set Price" },
  { value: "PERCENT_PRICE_DISCOUNT", label: "Percent Price Discount" },
  { value: "FLAT_PRICE_DISCOUNT", label: "Flat Price Discount" },
  { value: "FREE_DELIVERY", label: "Free Delivery" },
  { value: "SET_DELIVERY_FEE", label: "Set Delivery Fee" },
  { value: "REMOVE_DELIVERY_FEE", label: "Remove Delivery Fee" },
  { value: "BUY_X_GET_Y", label: "Buy X Get Y" },
  { value: "FREE_ITEM", label: "Free Item" },
  { value: "BUNDLE_PRICE", label: "Bundle Price" },
  { value: "FIXED_PRICE", label: "Fixed Price" },
]

const SCOPE_TYPES = [
  { value: "PRODUCT", label: "Product" },
  { value: "VARIANT", label: "Variant" },
  { value: "CATEGORY", label: "Category" },
  { value: "COLLECTION", label: "Collection" },
  { value: "MARKET", label: "Market (city prices)" },
  { value: "OUTLET", label: "Shop (nearest local)" },
  { value: "PINCODE", label: "Pincode" },
  { value: "CITY", label: "City" },
  { value: "REGION", label: "Region" },

]

const STACKING_STRATEGIES = [
  { value: "OVERRIDE", label: "Override" },
  { value: "STACK", label: "Stack" },
  { value: "STOP", label: "Stop" },
]

const DAYS_OF_WEEK = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]

interface ScopeEntry {
  scopeType: string
  scopeId: string
  isExclusion: boolean
}

interface RuleFormData {
  name: string
  type: string
  description: string
  visibility: string
  conditions: ConditionGroup
  action: RuleAction
  scopes: ScopeEntry[]
  startAt: string
  endAt: string
  daysOfWeek: string[]
  startTime: string
  endTime: string
  priority: number
  stackingStrategy: string
  couponCode: string
  usageLimit: number
  perUserLimit: number
  maximumDiscount: number
}

interface RuleEditFormProps {
  mode: "create" | "edit"
  ruleId?: string
  initialData?: Partial<RuleFormData>
  options?: RuleFormOptions
}

export function RuleEditForm({
  mode,
  ruleId,
  initialData,
  options = EMPTY_RULE_FORM_OPTIONS,
}: RuleEditFormProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const [tab, setTab] = useState("basic")
  const [error, setError] = useState<string | null>(null)
  const start: RuleFormData = {
    name: initialData?.name ?? "",
    type: initialData?.type ?? "PRICE_RULE",
    description: initialData?.description ?? "",

    visibility: initialData?.visibility ?? "VISIBLE",
    conditions: initialData?.conditions ?? { operator: "AND", rules: [] },
    action: initialData?.action ?? { type: "PERCENT_DISCOUNT", value: 0 },
    scopes: initialData?.scopes ?? [],
    startAt: initialData?.startAt ?? "",
    endAt: initialData?.endAt ?? "",
    daysOfWeek: initialData?.daysOfWeek ?? [],
    startTime: initialData?.startTime ?? "",
    endTime: initialData?.endTime ?? "",
    priority: initialData?.priority ?? 0,
    stackingStrategy: initialData?.stackingStrategy ?? "OVERRIDE",
    couponCode: initialData?.couponCode ?? "",
    usageLimit: initialData?.usageLimit ?? 0,
    perUserLimit: initialData?.perUserLimit ?? 0,
    maximumDiscount: initialData?.maximumDiscount ?? 0,
  }
  const [form, setForm] = useState(start)
  const dirty = JSON.stringify(form) !== JSON.stringify(start)

  function patch(updates: Partial<RuleFormData>) {
    setError(null)
    setForm((prev) => ({ ...prev, ...updates }))
  }

  function addScope() {
    patch({ scopes: [...form.scopes, { scopeType: "PRODUCT", scopeId: "", isExclusion: false }] })
  }

  function removeScope(index: number) {
    patch({ scopes: form.scopes.filter((_, i) => i !== index) })
  }

  function updateScope(index: number, updates: Partial<ScopeEntry>) {
    patch({
      scopes: form.scopes.map((s, i) => {
        if (i !== index) return s
        const next = { ...s, ...updates }
        // Changing type invalidates the previous ID (product id ≠ city name).
        if (updates.scopeType && updates.scopeType !== s.scopeType) {
          next.scopeId = ""
        }
        return next
      }),
    })
  }

  function toggleDay(day: string) {
    patch({
      daysOfWeek: form.daysOfWeek.includes(day)
        ? form.daysOfWeek.filter((d) => d !== day)
        : [...form.daysOfWeek, day],
    })
  }

  /** The first thing stopping this rule from being saved, and the tab it's on. */
  function problem(): [tab: string, message: string] | null {
    const { type, value, buyQuantity, getQuantity } = form.action
    if (!form.name.trim()) return ["basic", "Give the rule a name"]
    if (type.startsWith("PERCENT") && !(value > 0 && value <= 100)) return ["action", "Enter a percentage from 1 to 100"]
    if (type.startsWith("FLAT") && !(value > 0)) return ["action", "Enter how many rupees to take off"]
    if (type === "BUY_X_GET_Y" && !(buyQuantity && getQuantity)) return ["action", "Enter how many to buy and how many are free"]
    if (type === "FREE_ITEM" && !getQuantity) return ["action", "Enter how many items are free"]
    // Dropping an empty row would quietly make the rule apply to everything.
    const empty = form.scopes.findIndex((s) => !s.scopeId)
    if (empty >= 0) return ["scope", `Choose what row ${empty + 1} in Scope is for, or remove it`]
    if (form.startAt && form.endAt && form.startAt >= form.endAt) return ["schedule", "The end has to be after the start"]
    if (form.type === "COUPON_RULE" && !form.couponCode.trim()) return ["coupon", "Enter the coupon code"]
    return null
  }

  function handleSubmit(publish: boolean) {
    const wrong = problem()
    setError(wrong?.[1] ?? null)
    if (wrong) return setTab(wrong[0])
    // On an edit, an emptied field has to be sent as empty or the old value stays.
    const none = mode === "edit" ? null : undefined
    startTransition(async () => {
      try {
        const payload = {
          name: form.name,
          type: form.type,
          description: form.description,
          conditions: form.conditions,
          actions: form.action,
          priority: form.priority,
          stackingStrategy: form.stackingStrategy,

          visibility: form.visibility,
          maximumDiscount: form.maximumDiscount || none,
          usageLimit: form.usageLimit || none,
          perUserLimit: form.perUserLimit || none,
          startAt: fromDatetimeLocal(form.startAt),
          endAt: fromDatetimeLocal(form.endAt),
          daysOfWeek: form.daysOfWeek,
          startTime: form.startTime || null,
          endTime: form.endTime || null,
          scopes: form.scopes,
          couponCode: form.type === "COUPON_RULE" ? form.couponCode || undefined : undefined,
        }

        const { id } = mode === "edit" && ruleId ? await updateRule(ruleId, payload) : await createRule(payload)
        if (publish) {
          try {
            await publishRule(id)
          } catch (e) {
            // It is saved: only going live was refused. Its own page has the way on (approval).
            toast.warning(`Saved, but not live: ${errorText(e, "it couldn't be published")}`)
            router.push(`/admin/rules/${id}`)
            router.refresh()
            return
          }
        }
        toast.success(publish ? "Rule saved and live" : mode === "edit" ? "Rule saved" : "Rule saved as draft")
        router.push("/admin/rules")
        router.refresh()
      } catch (e) {
        setError(errorText(e, "Couldn't save the rule. Nothing was changed."))
      }
    })
  }

  return (
    <div className="space-y-6">
      <UnsavedGuard dirty={dirty && !isPending} />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
        <TabsList variant="line" className="-ml-2.5 h-auto max-w-full flex-wrap justify-start gap-y-2 group-data-horizontal/tabs:h-auto md:group-data-horizontal/tabs:h-auto [&>[data-slot=tabs-trigger]]:h-11 md:[&>[data-slot=tabs-trigger]]:h-8 [&>[data-slot=tabs-trigger]]:flex-none">
          <TabsTrigger value="basic">Basic</TabsTrigger>
          <TabsTrigger value="conditions">Conditions</TabsTrigger>
          <TabsTrigger value="action">Action</TabsTrigger>
          <TabsTrigger value="scope">Scope</TabsTrigger>
          <TabsTrigger value="schedule">Schedule</TabsTrigger>
          <TabsTrigger value="priority">Priority</TabsTrigger>
          {form.type === "COUPON_RULE" && (
            <TabsTrigger value="coupon">Coupon</TabsTrigger>
          )}
        </TabsList>

        {/* Basic */}
        <TabsContent value="basic">
          <Panel bodyClassName="p-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="name">Name</Label>
                  <Input
                    id="name"
                    aria-required="true"
                    value={form.name}
                    onChange={(e) => patch({ name: e.target.value })}
                    placeholder="e.g. Summer Sale 20% Off"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="type">Rule Type</Label>
                  <Select items={RULE_TYPES} value={form.type} onValueChange={(v) => v && patch({ type: v })}>
                    <SelectTrigger className="w-full" id="type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {RULE_TYPES.map((t) => (
                        <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  value={form.description}
                  onChange={(e) => patch({ description: e.target.value })}
                  placeholder="Describe what this rule does..."
                  rows={3}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="visibility">Visibility</Label>
                  <Select items={VISIBILITY_OPTIONS} value={form.visibility} onValueChange={(v) => v && patch({ visibility: v })}>
                    <SelectTrigger className="w-full" id="visibility">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {VISIBILITY_OPTIONS.map((v) => (
                        <SelectItem key={v.value} value={v.value}>{v.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </Panel>
        </TabsContent>

        {/* Conditions */}
        <TabsContent value="conditions">
          <Panel>
              <ConditionBuilder
                value={form.conditions}
                onChange={(conditions) => patch({ conditions })}
                options={options}
              />
            </Panel>
        </TabsContent>

        {/* Action */}
        <TabsContent value="action">
          <Panel bodyClassName="p-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="actionType">Action Type</Label>
                  <Select
                    items={ACTION_TYPES}
                    value={form.action.type}
                    onValueChange={(v) =>
                      v && patch({ action: { ...form.action, type: v as RuleAction["type"] } })
                    }
                  >
                    <SelectTrigger className="w-full" id="actionType">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ACTION_TYPES.map((a) => (
                        <SelectItem key={a.value} value={a.value}>{a.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                  <div className="space-y-2">
                    <Label htmlFor="actionValue">Value</Label>
                    <Input
                      id="actionValue"
                      aria-required={/^(PERCENT|FLAT)/.test(form.action.type)}
                      type="number"
                      value={form.action.value || ""}
                      onChange={(e) =>
                        patch({ action: { ...form.action, value: Number(e.target.value) } })
                      }
                      placeholder="e.g. 20 for 20%"
                    />
                  </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="maxDiscount">Maximum Discount (₹)</Label>
                <Input
                  id="maxDiscount"
                  type="number"
                  value={form.maximumDiscount || ""}
                  onChange={(e) => patch({ maximumDiscount: Number(e.target.value) })}
                  placeholder="Leave empty for no cap"
                />
              </div>
              {/* FREE_ITEM needs a Get quantity too — it is "the N cheapest
                  matching units are free", just without a purchase threshold. */}
              {(form.action.type === "BUY_X_GET_Y" ||
                form.action.type === "FREE_ITEM") && (
                <div className="grid gap-4 sm:grid-cols-2">
                  {form.action.type === "BUY_X_GET_Y" && (
                    <div className="space-y-2">
                      <Label htmlFor="buyQty">Buy Quantity</Label>
                      <Input
                        id="buyQty"
                        aria-required="true"
                        type="number"
                        value={form.action.buyQuantity || ""}
                        onChange={(e) =>
                          patch({
                            action: { ...form.action, buyQuantity: Number(e.target.value) },
                          })
                        }
                      />
                    </div>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="getQty">Get Quantity</Label>
                    <Input
                      id="getQty"
                      aria-required="true"
                      type="number"
                      value={form.action.getQuantity || ""}
                      onChange={(e) =>
                        patch({
                          action: { ...form.action, getQuantity: Number(e.target.value) },
                        })
                      }
                    />
                  </div>
                </div>
              )}
            </Panel>
        </TabsContent>

        {/* Scope */}
        <TabsContent value="scope">
          <Panel bodyClassName="p-5 space-y-3">
              {form.scopes.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No scopes defined. The rule will apply globally.
                </p>
              )}
              {form.scopes.map((scope, index) => (
                <div key={index} className="flex flex-wrap items-center gap-2 rounded-md border p-2">
                  <Select
                    items={SCOPE_TYPES}
                    value={scope.scopeType}
                    onValueChange={(v) => v && updateScope(index, { scopeType: v })}
                  >
                    <SelectTrigger className="w-[180px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SCOPE_TYPES.map((s) => (
                        <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <EntitySelect
                    value={scope.scopeId}
                    onChange={(scopeId) => updateScope(index, { scopeId })}
                    options={optionsForScopeType(scope.scopeType, options)}
                    placeholder="Select…"
                  />
                  <label className="flex items-center gap-1.5 text-sm whitespace-nowrap">
                    <Checkbox
                      checked={scope.isExclusion}
                      onCheckedChange={(checked) =>
                        updateScope(index, { isExclusion: checked === true })
                      }
                    />
                    Exclude
                  </label>
                  {/* Was a literal "×" character, which a screen reader
                      announces as "multiplication sign". */}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeScope(index)}
                    aria-label={`Remove scope ${index + 1}`}
                  >
                    <X aria-hidden />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={addScope}>
                <Plus data-icon="inline-start" />
                Add scope
              </Button>
            </Panel>
        </TabsContent>

        {/* Schedule */}
        <TabsContent value="schedule">
          <Panel bodyClassName="p-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="startAt">Start Date & Time (IST)</Label>
                  <Input
                    id="startAt"
                    type="datetime-local"
                    value={form.startAt}
                    onChange={(e) => patch({ startAt: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="endAt">End Date & Time (IST)</Label>
                  <Input
                    id="endAt"
                    type="datetime-local"
                    value={form.endAt}
                    onChange={(e) => patch({ endAt: e.target.value })}
                  />
                </div>
              </div>
              <Separator />
              <div className="space-y-2">
                <Label id="rule-active-days">Active days</Label>
                {/* Toggles, so they announce as pressed or not. Selection was
                    previously carried by fill alone with no state in the
                    accessibility tree at all. */}
                <div
                  role="group"
                  aria-labelledby="rule-active-days"
                  className="flex flex-wrap gap-2"
                >
                  {DAYS_OF_WEEK.map((day) => {
                    const on = form.daysOfWeek.includes(day)
                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleDay(day)}
                        className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                          on
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border hover:bg-muted"
                        }`}
                      >
                        {day}
                      </button>
                    )
                  })}
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="startTime">Start Time</Label>
                  <Input
                    id="startTime"
                    type="time"
                    value={form.startTime}
                    onChange={(e) => patch({ startTime: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="endTime">End Time</Label>
                  <Input
                    id="endTime"
                    type="time"
                    value={form.endTime}
                    onChange={(e) => patch({ endTime: e.target.value })}
                  />
                </div>
              </div>
            </Panel>
        </TabsContent>

        {/* Priority */}
        <TabsContent value="priority">
          <Panel bodyClassName="p-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="priority">Priority (0–100)</Label>
                  <Input
                    id="priority"
                    type="number"
                    min={0}
                    max={100}
                    value={form.priority}
                    onChange={(e) => patch({ priority: Number(e.target.value) })}
                  />
                  <p className="text-xs text-muted-foreground">
                    Higher priority rules are evaluated first.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="stacking">Stacking Strategy</Label>
                  <Select
                    items={STACKING_STRATEGIES}
                    value={form.stackingStrategy}
                    onValueChange={(v) => v && patch({ stackingStrategy: v })}
                  >
                    <SelectTrigger className="w-full" id="stacking">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STACKING_STRATEGIES.map((s) => (
                        <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </Panel>
        </TabsContent>

        {/* Coupon */}
        {form.type === "COUPON_RULE" && (
          <TabsContent value="coupon">
            <Panel bodyClassName="p-5 space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="couponCode">Coupon Code</Label>
                  <Input
                    id="couponCode"
                    aria-required="true"
                    value={form.couponCode}
                    onChange={(e) => patch({ couponCode: e.target.value.toUpperCase() })}
                    placeholder="e.g. SUMMER20"
                    className="font-mono uppercase"
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="usageLimit">Total Usage Limit</Label>
                    <Input
                      id="usageLimit"
                      type="number"
                      min={0}
                      value={form.usageLimit || ""}
                      onChange={(e) => patch({ usageLimit: Number(e.target.value) })}
                      placeholder="0 = unlimited"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="perUserLimit">Per-User Limit</Label>
                    <Input
                      id="perUserLimit"
                      type="number"
                      min={0}
                      value={form.perUserLimit || ""}
                      onChange={(e) => patch({ perUserLimit: Number(e.target.value) })}
                      placeholder="0 = unlimited"
                    />
                  </div>
                </div>
              </Panel>
          </TabsContent>
        )}
      </Tabs>

      {/* Follows the form as it's filled in. */}
      <aside className="xl:sticky xl:top-20">
        <RulePreview
          type={form.type}
          action={form.action}
          maximumDiscount={form.maximumDiscount}
          couponCode={form.couponCode}
          conditionCount={form.conditions.rules.length}
          scopeCount={form.scopes.length}
        />
      </aside>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-pn-danger-tint px-4 py-3 text-sm font-medium text-pn-danger-ink">
          {error}
        </p>
      )}
      {/* Same place and order as the product form: right-aligned, the
          primary action last. */}
      <div className="flex flex-wrap items-center justify-end gap-2" aria-busy={isPending}>
        <Button
          variant="outline"
          disabled={isPending}
          onClick={() => handleSubmit(true)}
        >
          <ButtonSpinner pending={isPending}>
            <Rocket />
          </ButtonSpinner>
          {mode === "edit" ? "Save & publish" : "Create & publish"}
        </Button>
        <Button
          disabled={isPending}
          onClick={() => handleSubmit(false)}
        >
          <ButtonSpinner pending={isPending}>
            <Save />
          </ButtonSpinner>
          {mode === "edit" ? "Save changes" : "Save draft"}
        </Button>
        {isPending && (
          <span className="sr-only" role="status">
            Saving rule
          </span>
        )}
      </div>
    </div>
  )
}
