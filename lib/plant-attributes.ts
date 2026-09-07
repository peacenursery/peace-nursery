/**
 * The canonical vocabulary for a plant's care attributes.
 *
 * Product stores these as plain strings (the schema uses no enums anywhere),
 * so this module is the only place that knows which strings are legal and what
 * they read as. The admin form, the zod validation in lib/actions/products.ts,
 * the product-page spec chips and the shop filters all import from here — a
 * value added in one place must not need finding in four.
 *
 * `label` is the filter/admin wording. `chip` is the longer, warmer line the
 * product page shows, which is why "LOW" light reads as "Happy far from a
 * window" rather than "Low".
 */

export type AttributeOption<T extends string> = {
  value: T;
  label: string;
  chip: string;
};

export const LIGHT_NEEDS = [
  { value: "LOW", label: "Low light", chip: "Happy well away from a window" },
  { value: "MEDIUM", label: "Medium light", chip: "A bright room, no direct sun" },
  {
    value: "BRIGHT_INDIRECT",
    label: "Bright indirect",
    chip: "Bright indirect light, no harsh midday sun",
  },
  { value: "FULL_SUN", label: "Full sun", chip: "Six hours of direct sun" },
] as const satisfies readonly AttributeOption<string>[];

export const WATER_NEEDS = [
  { value: "LOW", label: "Low water", chip: "Every 2–3 weeks, let it dry out" },
  { value: "MODERATE", label: "Moderate water", chip: "About once a week" },
  { value: "HIGH", label: "Thirsty", chip: "Twice a week, keep it moist" },
] as const satisfies readonly AttributeOption<string>[];

export const ENVIRONMENTS = [
  { value: "INDOOR", label: "Indoor", chip: "Grows indoors year round" },
  { value: "PARTIAL_SHADE", label: "Partial shade", chip: "Balcony or shaded verandah" },
  { value: "FULL_SUN", label: "Full sun", chip: "Terrace, garden or open balcony" },
] as const satisfies readonly AttributeOption<string>[];

export const DIFFICULTIES = [
  {
    value: "BEGINNER",
    label: "Beginner friendly",
    chip: "Forgiving — hard to get wrong",
  },
  { value: "INTERMEDIATE", label: "Intermediate", chip: "Wants a routine" },
  { value: "EXPERT", label: "Expert", chip: "Fussy about humidity and light" },
] as const satisfies readonly AttributeOption<string>[];

export type LightNeed = (typeof LIGHT_NEEDS)[number]["value"];
export type WaterNeed = (typeof WATER_NEEDS)[number]["value"];
export type Environment = (typeof ENVIRONMENTS)[number]["value"];
export type Difficulty = (typeof DIFFICULTIES)[number]["value"];

export const LIGHT_VALUES = LIGHT_NEEDS.map((o) => o.value);
export const WATER_VALUES = WATER_NEEDS.map((o) => o.value);
export const ENVIRONMENT_VALUES = ENVIRONMENTS.map((o) => o.value);
export const DIFFICULTY_VALUES = DIFFICULTIES.map((o) => o.value);

function lookup<T extends readonly AttributeOption<string>[]>(
  options: T,
  value: string | null | undefined
): T[number] | null {
  if (!value) return null;
  return options.find((o) => o.value === value) ?? null;
}

export const lightNeed = (v: string | null | undefined) => lookup(LIGHT_NEEDS, v);
export const waterNeed = (v: string | null | undefined) => lookup(WATER_NEEDS, v);
export const environment = (v: string | null | undefined) =>
  lookup(ENVIRONMENTS, v);
export const difficulty = (v: string | null | undefined) =>
  lookup(DIFFICULTIES, v);

/**
 * Narrow an untrusted string (a query param, a form field) to a legal value.
 * Anything unrecognised becomes undefined so it can be dropped from a filter
 * rather than returning nothing.
 */
export function asAttribute(
  values: readonly string[],
  raw: string | string[] | undefined
): string | undefined {
  if (typeof raw !== "string") return undefined;
  return values.includes(raw) ? raw : undefined;
}

/** Pet safety is tri-state, so it gets its own reading rather than a lookup. */
export function petSafetyChip(petSafe: boolean | null | undefined): string | null {
  if (petSafe === true) return "Safe around cats and dogs";
  if (petSafe === false) return "Toxic if chewed — keep away from pets";
  return null;
}

/**
 * True when a product has enough filled in to be worth showing a care panel
 * for. A ceramic pot has none of this and should get no panel at all rather
 * than an empty one.
 */
export function hasCareAttributes(product: {
  lightNeed?: string | null;
  waterNeed?: string | null;
  petSafe?: boolean | null;
  soilNote?: string | null;
}): boolean {
  return Boolean(
    product.lightNeed ||
      product.waterNeed ||
      typeof product.petSafe === "boolean" ||
      product.soilNote
  );
}
