"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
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
import {
  EMPTY_RULE_FORM_OPTIONS,
  optionsForScopeType,
  type RuleFormOptions,
} from "@/lib/admin/rule-form-options"
import { toast } from "sonner"
import { Save, Rocket, X } from "lucide-react"
import { ButtonSpinner } from "@/components/ui/loaders"
import { QUICK_COMMERCE_ENABLED } from "@/lib/constants"

const RULE_TYPES = [
  { value: "PRICE_RULE", label: "Pricing Rule" },
  { value: "DELIVERY_RULE", label: "Delivery Rule" },
  { value: "PROMOTION_RULE", label: "Promotion Rule" },
  { value: "COUPON_RULE", label: "Coupon Rule" },
]

const COMMERCE_MODES = [
  { value: "STANDARD", label: "Standard" },
  ...(QUICK_COMMERCE_ENABLED
    ? [
        { value: "QUICK", label: "Quick" },
        { value: "BOTH", label: "Both" },
      ]
    : [{ value: "BOTH", label: "Both" }]),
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
  { value: "SERVICE_ZONE", label: "Service Zone" },
  { value: "PINCODE", label: "Pincode" },
  { value: "CITY", label: "City" },
  { value: "REGION", label: "Region" },
  { value: "FULFILMENT_LOCATION", label: "Fulfilment Location" },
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
  commerceMode: string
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

  const [form, setForm] = useState<RuleFormData>({
    name: initialData?.name ?? "",
    type: initialData?.type ?? "PRICE_RULE",
    description: initialData?.description ?? "",
    commerceMode: initialData?.commerceMode ?? "BOTH",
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
  })

  function patch(updates: Partial<RuleFormData>) {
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

  function handleSubmit(publish: boolean) {
    startTransition(async () => {
      try {
        const payload = {
          name: form.name,
          type: form.type,
          description: form.description || undefined,
          conditions: form.conditions,
          actions: form.action,
          priority: form.priority,
          stackingStrategy: form.stackingStrategy,
          commerceMode: form.commerceMode,
          visibility: form.visibility,
          maximumDiscount: form.maximumDiscount || undefined,
          usageLimit: form.usageLimit || undefined,
          perUserLimit: form.perUserLimit || undefined,
          startAt: form.startAt ? new Date(form.startAt) : undefined,
          endAt: form.endAt ? new Date(form.endAt) : undefined,
          daysOfWeek: form.daysOfWeek.length > 0 ? form.daysOfWeek : undefined,
          startTime: form.startTime || undefined,
          endTime: form.endTime || undefined,
          scopes: form.scopes.filter((s) => s.scopeId),
          couponCode: form.type === "COUPON_RULE" ? form.couponCode || undefined : undefined,
        }

        if (mode === "edit" && ruleId) {
          await updateRule(ruleId, payload)
          if (publish) await publishRule(ruleId)
          toast.success(publish ? "Rule updated & published" : "Rule updated")
        } else {
          const created = await createRule(payload)
          if (publish) await publishRule(created.id)
          toast.success(publish ? "Rule created & published" : "Rule saved as draft")
        }
        router.push("/admin/rules")
        router.refresh()
      } catch {
        toast.error("Failed to save rule")
      }
    })
  }

  return (
    <div className="space-y-6">
      <Tabs defaultValue="basic">
        <TabsList variant="line">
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
          <Card>
            <CardHeader>
              <CardTitle>Basic Information</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="name">Name</Label>
                  <Input
                    id="name"
                    value={form.name}
                    onChange={(e) => patch({ name: e.target.value })}
                    placeholder="e.g. Summer Sale 20% Off"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="type">Rule Type</Label>
                  <Select value={form.type} onValueChange={(v) => v && patch({ type: v })}>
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
                  <Label htmlFor="commerceMode">Commerce Mode</Label>
                  <Select value={form.commerceMode ?? ""} onValueChange={(v) => v && patch({ commerceMode: v })}>
                    <SelectTrigger className="w-full" id="commerceMode">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {COMMERCE_MODES.map((m) => (
                        <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="visibility">Visibility</Label>
                  <Select value={form.visibility} onValueChange={(v) => v && patch({ visibility: v })}>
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
            </CardContent>
          </Card>
        </TabsContent>

        {/* Conditions */}
        <TabsContent value="conditions">
          <Card>
            <CardHeader>
              <CardTitle>Conditions</CardTitle>
            </CardHeader>
            <CardContent>
              <ConditionBuilder
                value={form.conditions}
                onChange={(conditions) => patch({ conditions })}
                options={options}
              />
            </CardContent>
          </Card>
        </TabsContent>

        {/* Action */}
        <TabsContent value="action">
          <Card>
            <CardHeader>
              <CardTitle>Action</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="actionType">Action Type</Label>
                  <Select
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
                {form.action.type === "ADJUST_PRICE" ? (
                  <AdjustPriceValueField
                    value={form.action.value}
                    onChange={(value) => patch({ action: { ...form.action, value } })}
                  />
                ) : (
                  <div className="space-y-2">
                    <Label htmlFor="actionValue">Value</Label>
                    <Input
                      id="actionValue"
                      type="number"
                      value={form.action.value || ""}
                      onChange={(e) =>
                        patch({ action: { ...form.action, value: Number(e.target.value) } })
                      }
                      placeholder="e.g. 20 for 20%"
                    />
                  </div>
                )}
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
            </CardContent>
          </Card>
        </TabsContent>

        {/* Scope */}
        <TabsContent value="scope">
          <Card>
            <CardHeader>
              <CardTitle>Scope</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {form.scopes.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No scopes defined. The rule will apply globally.
                </p>
              )}
              {form.scopes.map((scope, index) => (
                <div key={index} className="flex items-center gap-2 rounded-md border bg-card p-2">
                  <Select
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
                + Add Scope
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Schedule */}
        <TabsContent value="schedule">
          <Card>
            <CardHeader>
              <CardTitle>Schedule</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="startAt">Start Date & Time</Label>
                  <Input
                    id="startAt"
                    type="datetime-local"
                    value={form.startAt}
                    onChange={(e) => patch({ startAt: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="endAt">End Date & Time</Label>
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
            </CardContent>
          </Card>
        </TabsContent>

        {/* Priority */}
        <TabsContent value="priority">
          <Card>
            <CardHeader>
              <CardTitle>Priority & Stacking</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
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
            </CardContent>
          </Card>
        </TabsContent>

        {/* Coupon */}
        {form.type === "COUPON_RULE" && (
          <TabsContent value="coupon">
            <Card>
              <CardHeader>
                <CardTitle>Coupon Settings</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="couponCode">Coupon Code</Label>
                  <Input
                    id="couponCode"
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
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>

      <div className="flex items-center gap-3" aria-busy={isPending}>
        <Button
          disabled={isPending || !form.name}
          onClick={() => handleSubmit(false)}
        >
          <ButtonSpinner pending={isPending}>
            <Save />
          </ButtonSpinner>
          {mode === "edit" ? "Save Changes" : "Save Draft"}
        </Button>
        <Button
          variant="secondary"
          disabled={isPending || !form.name}
          onClick={() => handleSubmit(true)}
        >
          <ButtonSpinner pending={isPending}>
            <Rocket />
          </ButtonSpinner>
          {mode === "edit" ? "Save & Publish" : "Create & Publish"}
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

/**
 * ADJUST_PRICE encodes its direction in the sign of `value` (negative adds
 * to the price, positive subtracts from it — lib/commerce/pricing.ts does
 * `effectivePrice -= discountAmount`). That is exactly the kind of thing an
 * admin "corrects" by flipping the sign, silently turning a surcharge into
 * a giveaway. This field makes the direction an explicit choice instead of
 * a number an admin has to interpret, and computes the signed value itself.
 */
function AdjustPriceValueField({
  value,
  onChange,
}: {
  value: number
  onChange: (value: number) => void
}) {
  const direction = value < 0 ? "SURCHARGE" : "DISCOUNT"
  const magnitude = Math.abs(value || 0)

  function setDirection(next: string | null) {
    if (!next) return
    onChange(next === "SURCHARGE" ? -magnitude : magnitude)
  }

  function setMagnitude(next: number) {
    const abs = Math.abs(next)
    onChange(direction === "SURCHARGE" ? -abs : abs)
  }

  return (
    <div className="space-y-2 sm:col-span-2">
      <Label id="rule-price-adjustment">Price adjustment</Label>
      <div className="flex items-center gap-2">
        <Select value={direction} onValueChange={setDirection}>
          <SelectTrigger
            className="w-[180px]"
            aria-labelledby="rule-price-adjustment"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="SURCHARGE">Surcharge (adds to price)</SelectItem>
            <SelectItem value="DISCOUNT">Discount (reduces price)</SelectItem>
          </SelectContent>
        </Select>
        <div className="relative w-[140px]">
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
            ₹
          </span>
          <Input
            type="number"
            min={0}
            className="pl-6"
            value={magnitude || ""}
            onChange={(e) => setMagnitude(Number(e.target.value))}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {direction === "SURCHARGE"
          ? `Adds ₹${magnitude || 0} to the item's price.`
          : `Reduces the item's price by ₹${magnitude || 0}.`}{" "}
        Stored as <span className="font-mono">{value || 0}</span>.
      </p>
    </div>
  )
}
