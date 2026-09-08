import { Droplets, Sun, Sprout } from "lucide-react";
import { lightNeed, waterNeed } from "@/lib/plant-attributes";

/**
 * The compact "how easy is it to care?" strip, plus whatever plant-specific
 * tips the admin wrote.
 *
 * This is the short answer; the Care tab further down holds the long one.
 * The two come from different columns on purpose — careGuide is prose, these
 * are the two facts and the handful of lines a customer actually acts on.
 */
export function ProductCarePanel({
  product,
}: {
  product: {
    lightNeed: string | null;
    waterNeed: string | null;
    wateringIntervalDays: number | null;
    careTips: string[];
  };
}) {
  const light = lightNeed(product.lightNeed);
  const water = waterNeed(product.waterNeed);
  const waterLine = product.wateringIntervalDays
    ? `Once every ${product.wateringIntervalDays} days`
    : water?.chip;

  if (!light && !waterLine && product.careTips.length === 0) return null;

  return (
    <section className="rounded-panel bg-pn-sage-100 p-5 md:p-6">
      <h2 className="pn-card-title">How easy is it to care for?</h2>

      {(light || waterLine) && (
        <dl className="mt-4 grid gap-4 sm:grid-cols-2">
          {waterLine && (
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-pn-neutral-0">
                <Droplets className="size-4 text-pn-green-700" aria-hidden />
              </span>
              <div>
                <dt className="text-sm font-medium">Water</dt>
                <dd className="text-xs text-muted-foreground">{waterLine}</dd>
              </div>
            </div>
          )}

          {light && (
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-pn-neutral-0">
                <Sun className="size-4 text-pn-gold-600" aria-hidden />
              </span>
              <div>
                <dt className="text-sm font-medium">Light</dt>
                <dd className="text-xs text-muted-foreground">{light.chip}</dd>
              </div>
            </div>
          )}
        </dl>
      )}

      {product.careTips.length > 0 && (
        <ul className="mt-5 space-y-2 border-t border-foreground/10 pt-5">
          {product.careTips.map((tip) => (
            <li key={tip} className="flex items-start gap-2.5 text-sm">
              <Sprout
                className="mt-0.5 size-3.5 shrink-0 text-pn-green-700"
                aria-hidden
              />
              <span className="text-muted-foreground">{tip}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * The finger test, which is the same advice for every plant we sell and so is
 * written here rather than stored per product. It is the single most useful
 * thing to tell someone who has just bought their first plant.
 */
export function WateringTestCard() {
  return (
    <section className="overflow-hidden rounded-panel bg-pn-forest-pine p-6 text-pn-neutral-0 md:p-8">
      <p className="pn-eyebrow text-pn-marigold">
        Know when to water your plant
      </p>
      <h2 className="pn-editorial mt-2.5 text-[length:var(--pn-text-h3)] leading-tight">
        The one-finger test
      </h2>
      <p className="mt-3.5 text-sm text-muted-foreground">
        Push a finger into the soil, up to the first knuckle.
      </p>
      <ul className="mt-4 space-y-2 text-sm">
        <li className="flex items-start gap-2.5">
          <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-pn-marigold" />
          Dry to the touch: time to water.
        </li>
        <li className="flex items-start gap-2.5">
          <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-pn-marigold" />
          Still damp: leave it another day and check again.
        </li>
      </ul>
    </section>
  );
}
