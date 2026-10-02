"use client"

import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { RuleFormOption } from "@/lib/admin/rule-form-options"

/**
 * Dropdown for entity / location values. Falls back to a text input when
 * there are no options yet (empty seed, or a type we do not catalogue).
 */
export function EntitySelect({
  value,
  onChange,
  options,
  placeholder = "Select…",
  className = "flex-1 min-w-[140px]",
  allowTextFallback = true,
}: {
  value: string
  onChange: (value: string) => void
  options: RuleFormOption[]
  placeholder?: string
  className?: string
  allowTextFallback?: boolean
}) {
  if (options.length === 0) {
    if (!allowTextFallback) {
      return (
        <Select disabled value={null}>
          <SelectTrigger className={className}>
            <SelectValue placeholder="No options available" />
          </SelectTrigger>
        </Select>
      )
    }
    return (
      <Input
        className={className}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    )
  }

  // Keep a selected value visible even if it dropped out of the catalogue
  // (archived product, deleted zone) so edits do not silently blank the field.
  const hasCurrent = value !== "" && options.some((o) => o.value === value)
  const items = hasCurrent || value === ""
    ? options
    : [...options, { value, label: `${value} (missing)` }]

  return (
    <Select
      value={value || null}
      onValueChange={(v) => onChange(v ?? "")}
    >
      <SelectTrigger className={className}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {items.map((opt) => (
          <SelectItem key={opt.value} value={opt.value}>
            {opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
