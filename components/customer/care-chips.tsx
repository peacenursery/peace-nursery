import { Droplets, PawPrint, Sprout, Sun } from "lucide-react";
import {
  lightNeed,
  petSafetyChip,
  waterNeed,
  hasCareAttributes,
} from "@/lib/plant-attributes";

type Tone = "sage" | "sun" | "clay" | "alert";

/**
 * Each chip gets its own tint rather than four identical grey boxes: the
 * panel is scanned, not read, and colour is what makes "toxic to pets"
 * findable in one glance. Tints stay pale so the photography still leads
 * (Guide §10).
 */
const TONES: Record<Tone, string> = {
  sage: "bg-pn-sage-100 text-pn-charcoal",
  sun: "bg-pn-gold-50 text-pn-charcoal",
  clay: "bg-pn-neutral-100 text-pn-charcoal",
  alert: "bg-pn-danger-tint text-pn-charcoal",
};

const ICON_TONES: Record<Tone, string> = {
  sage: "text-pn-green-700",
  sun: "text-pn-gold-600",
  clay: "text-pn-neutral-700",
  alert: "text-pn-danger-ink",
};

/**
 * The product page's care panel: four facts a plant buyer decides on before
 * anything else — will it live where I want to put it, how often must I
 * remember it, what soil comes with it, will it hurt the cat.
 *
 * Every chip is omitted when its column is null. A ceramic pot renders
 * nothing here rather than four rows of "Not stated", and a plant with only
 * light filled in shows one chip and still looks deliberate.
 */
export function CareChips({
  product,
}: {
  product: {
    lightNeed: string | null;
    waterNeed: string | null;
    petSafe: boolean | null;
    soilNote: string | null;
    wateringIntervalDays: number | null;
  };
}) {
  if (!hasCareAttributes(product)) return null;

  const light = lightNeed(product.lightNeed);
  const water = waterNeed(product.waterNeed);
  const pets = petSafetyChip(product.petSafe);

  // The qualitative label leads, but a stated interval is the more useful
  // number, so it wins the line when both exist.
  const waterLine = product.wateringIntervalDays
    ? `About every ${product.wateringIntervalDays} days`
    : water?.chip;

  const chips: {
    key: string;
    icon: typeof Sun;
    title: string;
    detail: string;
    tone: Tone;
  }[] = [];

  if (light) {
    chips.push({
      key: "light",
      icon: Sun,
      title: "Light",
      detail: light.chip,
      tone: "sun",
    });
  }

  if (waterLine) {
    chips.push({
      key: "water",
      icon: Droplets,
      title: "Water",
      detail: waterLine,
      tone: "sage",
    });
  }

  if (product.soilNote) {
    chips.push({
      key: "soil",
      icon: Sprout,
      title: "Soil",
      detail: product.soilNote,
      tone: "clay",
    });
  }

  if (pets) {
    chips.push({
      key: "pets",
      icon: PawPrint,
      title: "Pets",
      detail: pets,
      // Toxicity is the one thing here worth breaking the calm palette for.
      tone: product.petSafe ? "sage" : "alert",
    });
  }

  return (
    <ul className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
      {chips.map(({ key, icon: Icon, title, detail, tone }) => (
        <li
          key={key}
          className={`flex items-start gap-3 rounded-card px-3.5 py-3 ${TONES[tone]}`}
        >
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-pn-neutral-0/70">
            <Icon className={`size-4 ${ICON_TONES[tone]}`} aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold">{title}</span>
            <span className="block text-xs leading-snug text-muted-foreground">
              {detail}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
