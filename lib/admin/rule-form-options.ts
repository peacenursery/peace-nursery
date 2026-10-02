/**
 * Lookup rows for rule Scope / Condition value selects.
 * Values match commerce engine semantics (ids vs name strings).
 */
export type RuleFormOption = {
  value: string
  label: string
}

export type RuleFormOptions = {
  products: RuleFormOption[]
  variants: RuleFormOption[]
  categories: RuleFormOption[]
  collections: RuleFormOption[]
  serviceZones: RuleFormOption[]
  fulfilmentLocations: RuleFormOption[]
  cities: RuleFormOption[]
  regions: RuleFormOption[]
  pincodes: RuleFormOption[]
}

export const EMPTY_RULE_FORM_OPTIONS: RuleFormOptions = {
  products: [],
  variants: [],
  categories: [],
  collections: [],
  serviceZones: [],
  fulfilmentLocations: [],
  cities: [],
  regions: [],
  pincodes: [],
}

/** Options for a rule scope row's ID field. */
export function optionsForScopeType(
  scopeType: string,
  options: RuleFormOptions
): RuleFormOption[] {
  switch (scopeType) {
    case "PRODUCT":
      return options.products
    case "VARIANT":
      return options.variants
    case "CATEGORY":
      return options.categories
    case "COLLECTION":
      return options.collections
    case "SERVICE_ZONE":
      return options.serviceZones
    case "FULFILMENT_LOCATION":
      return options.fulfilmentLocations
    case "CITY":
      return options.cities
    case "REGION":
      return options.regions
    case "PINCODE":
      return options.pincodes
    default:
      return []
  }
}

/** Options for condition value fields that should be picks, not free text. */
export function optionsForConditionField(
  field: string,
  options: RuleFormOptions
): RuleFormOption[] {
  switch (field) {
    case "location.city":
      return options.cities
    case "location.pincode":
      return options.pincodes
    case "location.serviceZone":
      return options.serviceZones
    case "location.fulfilmentLocation":
      return options.fulfilmentLocations
    default:
      return []
  }
}
