"use client"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type {
  ConditionGroup,
  RuleCondition,
  ConditionOperator,
  LogicalOperator,
} from "@/lib/commerce/types"
import { toPaise, toRupees } from "@/lib/commerce/money"
import { Plus, Trash2 } from "lucide-react"
import { QUICK_COMMERCE_ENABLED } from "@/lib/constants"
import { EntitySelect } from "@/components/admin/rules/entity-select"
import {
  EMPTY_RULE_FORM_OPTIONS,
  optionsForConditionField,
  type RuleFormOptions,
} from "@/lib/admin/rule-form-options"

const FIELD_OPTIONS = [
  { value: "commerceMode", label: "Commerce Mode", type: "enum" as const },
  { value: "cart.subtotal", label: "Cart Subtotal (₹)", type: "money" as const },
  { value: "cart.totalQuantity", label: "Cart Quantity", type: "number" as const },
  { value: "location.city", label: "City", type: "string" as const },
  { value: "location.pincode", label: "Pincode", type: "string" as const },
  { value: "location.serviceZone", label: "Service Zone", type: "string" as const },
  { value: "location.fulfilmentLocation", label: "Fulfilment Location", type: "string" as const },
  { value: "user.isNew", label: "New User", type: "boolean" as const },
  { value: "user.isFirstOrder", label: "First Order", type: "boolean" as const },
  { value: "user.orderCount", label: "Order Count", type: "number" as const },
  { value: "dayOfWeek", label: "Day of Week", type: "enum" as const },
  { value: "time", label: "Time", type: "time" as const },
] as const

type FieldType = (typeof FIELD_OPTIONS)[number]["type"]

const OPERATORS_BY_TYPE: Record<FieldType, { value: ConditionOperator; label: string }[]> = {
  number: [
    { value: "GREATER_THAN", label: ">" },
    { value: "GREATER_THAN_OR_EQUAL", label: ">=" },
    { value: "LESS_THAN", label: "<" },
    { value: "LESS_THAN_OR_EQUAL", label: "<=" },
    { value: "EQUALS", label: "=" },
    { value: "BETWEEN", label: "Between" },
  ],
  money: [
    { value: "GREATER_THAN", label: ">" },
    { value: "GREATER_THAN_OR_EQUAL", label: ">=" },
    { value: "LESS_THAN", label: "<" },
    { value: "LESS_THAN_OR_EQUAL", label: "<=" },
    { value: "EQUALS", label: "=" },
    { value: "BETWEEN", label: "Between" },
  ],
  string: [
    { value: "EQUALS", label: "Equals" },
    { value: "NOT_EQUALS", label: "Not Equals" },
    { value: "IN", label: "In" },
    { value: "CONTAINS", label: "Contains" },
    { value: "STARTS_WITH", label: "Starts With" },
  ],
  boolean: [{ value: "EQUALS", label: "Equals" }],
  enum: [
    { value: "EQUALS", label: "Equals" },
    { value: "IN", label: "In" },
  ],
  time: [
    { value: "EQUALS", label: "Equals" },
    { value: "BEFORE", label: "Before" },
    { value: "AFTER", label: "After" },
  ],
}

function getFieldType(field: string): FieldType {
  return FIELD_OPTIONS.find((f) => f.value === field)?.type ?? "string"
}

function getOperators(field: string) {
  return OPERATORS_BY_TYPE[getFieldType(field)] ?? OPERATORS_BY_TYPE.string
}

// The raw stored value's unit depends on the field's type (e.g. "money"
// fields store paise, "number" fields store a bare count) -- carrying a
// value over across a field switch would reinterpret it through the new
// type's display/conversion (a quantity of 5 becomes ₹0.05 once shown
// through the money field's toRupees). Always reset to a safe, correctly
// typed default instead.
function defaultValueForType(type: FieldType): unknown {
  switch (type) {
    case "boolean":
      return true
    case "number":
    case "money":
      return 0
    default:
      return ""
  }
}

interface ConditionBuilderProps {
  value: ConditionGroup
  onChange: (group: ConditionGroup) => void
  options?: RuleFormOptions
}

export function ConditionBuilder({
  value,
  onChange,
  options = EMPTY_RULE_FORM_OPTIONS,
}: ConditionBuilderProps) {
  const conditions = (value.rules ?? []) as RuleCondition[]

  function setOperator(op: LogicalOperator) {
    onChange({ ...value, operator: op })
  }

  function addCondition() {
    onChange({
      ...value,
      rules: [
        ...conditions,
        { field: "cart.subtotal", operator: "GREATER_THAN", value: 0 },
      ],
    })
  }

  function removeCondition(index: number) {
    onChange({
      ...value,
      rules: conditions.filter((_, i) => i !== index),
    })
  }

  function updateCondition(index: number, patch: Partial<RuleCondition>) {
    const updated = conditions.map((c, i) => {
      if (i !== index) return c
      const merged = { ...c, ...patch }
      if (patch.field && patch.field !== c.field) {
        const ops = getOperators(patch.field)
        merged.operator = ops[0].value
        merged.value = defaultValueForType(getFieldType(patch.field))
      }
      return merged
    })
    onChange({ ...value, rules: updated })
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-foreground">Match</span>
        <div className="inline-flex rounded-md border">
          <button
            type="button"
            onClick={() => setOperator("AND")}
            className={`px-3 py-1 text-xs font-medium rounded-l-md transition-colors ${
              value.operator === "AND"
                ? "bg-primary text-primary-foreground"
                : "hover:bg-muted"
            }`}
          >
            ALL
          </button>
          <button
            type="button"
            onClick={() => setOperator("OR")}
            className={`px-3 py-1 text-xs font-medium rounded-r-md transition-colors ${
              value.operator === "OR"
                ? "bg-primary text-primary-foreground"
                : "hover:bg-muted"
            }`}
          >
            ANY
          </button>
        </div>
        <span className="text-sm text-muted-foreground">of the following conditions</span>
      </div>

      <div className="space-y-2">
        {conditions.map((condition, index) => (
          <ConditionRow
            key={index}
            condition={condition}
            options={options}
            onChange={(patch) => updateCondition(index, patch)}
            onRemove={() => removeCondition(index)}
          />
        ))}
      </div>

      <Button type="button" variant="outline" size="sm" onClick={addCondition}>
        <Plus /> Add Condition
      </Button>
    </div>
  )
}

function ConditionRow({
  condition,
  options,
  onChange,
  onRemove,
}: {
  condition: RuleCondition
  options: RuleFormOptions
  onChange: (patch: Partial<RuleCondition>) => void
  onRemove: () => void
}) {
  const fieldType = getFieldType(condition.field)
  const operators = getOperators(condition.field)

  return (
    <div className="flex items-center gap-2 rounded-md border bg-card p-2">
      <Select
        value={condition.field}
        onValueChange={(val) => onChange({ field: val ?? "" })}
      >
        <SelectTrigger className="w-[180px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {FIELD_OPTIONS.map((f) => (
            <SelectItem key={f.value} value={f.value}>
              {f.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={condition.operator}
        onValueChange={(val) => onChange({ operator: (val ?? "EQUALS") as ConditionOperator })}
      >
        <SelectTrigger className="w-[130px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {operators.map((op) => (
            <SelectItem key={op.value} value={op.value}>
              {op.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <ValueInput
        fieldType={fieldType}
        field={condition.field}
        value={condition.value}
        options={options}
        onChange={(val) => onChange({ value: val })}
      />

      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onRemove}
        aria-label="Remove this condition"
      >
        <Trash2 className="size-4 text-muted-foreground" aria-hidden />
      </Button>
    </div>
  )
}

function ValueInput({
  fieldType,
  field,
  value,
  options,
  onChange,
}: {
  fieldType: FieldType
  field: string
  value: unknown
  options: RuleFormOptions
  onChange: (v: unknown) => void
}) {
  const entityOptions = optionsForConditionField(field, options)
  if (
    field === "location.city" ||
    field === "location.pincode" ||
    field === "location.serviceZone" ||
    field === "location.fulfilmentLocation"
  ) {
    return (
      <EntitySelect
        value={String(value ?? "")}
        onChange={onChange}
        options={entityOptions}
        placeholder="Select…"
      />
    )
  }
  if (fieldType === "boolean") {
    return (
      <Select
        value={String(value ?? "true")}
        onValueChange={(v) => onChange(v === "true")}
      >
        <SelectTrigger className="w-[100px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="true">Yes</SelectItem>
          <SelectItem value="false">No</SelectItem>
        </SelectContent>
      </Select>
    )
  }

  if (field === "commerceMode") {
    return (
      <Select
        value={String(value ?? "STANDARD")}
        onValueChange={onChange}
      >
        <SelectTrigger className="w-[140px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="STANDARD">Standard</SelectItem>
          {QUICK_COMMERCE_ENABLED && (
            <SelectItem value="QUICK">Quick</SelectItem>
          )}
        </SelectContent>
      </Select>
    )
  }

  if (field === "dayOfWeek") {
    return (
      <Select
        value={String(value ?? "MON")}
        onValueChange={onChange}
      >
        <SelectTrigger className="w-[120px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((d) => (
            <SelectItem key={d} value={d}>{d}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    )
  }

  if (fieldType === "number") {
    return (
      <Input
        type="number"
        className="w-[140px]"
        value={String(value ?? "")}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    )
  }

  if (fieldType === "money") {
    // Stored value is PAISE (compared raw against ctx.cart.subtotal, which is
    // paise) — this is the one conversion boundary where the admin authors
    // and sees RUPEES, consistent with how the action Value field behaves.
    const rupeeValue =
      typeof value === "number" && Number.isFinite(value) ? toRupees(value) : ""
    return (
      <div className="relative w-[140px]">
        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
          ₹
        </span>
        <Input
          type="number"
          className="pl-6"
          value={String(rupeeValue)}
          onChange={(e) => {
            const rupees = Number(e.target.value)
            onChange(Number.isFinite(rupees) ? toPaise(rupees) : 0)
          }}
        />
      </div>
    )
  }

  if (fieldType === "time") {
    return (
      <Input
        type="time"
        className="w-[140px]"
        value={String(value ?? "")}
        onChange={(e) => onChange(e.target.value)}
      />
    )
  }

  return (
    <Input
      className="flex-1 min-w-[140px]"
      placeholder="Value"
      value={String(value ?? "")}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}
