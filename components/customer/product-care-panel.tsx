import { Sprout } from "lucide-react";

/**
 * The plant-specific tips the admin wrote. Light and water live in the care
 * chips under the buy panel; repeating them here made the page say
 * everything twice.
 */
export function ProductCarePanel({ product }: { product: { careTips: string[] } }) {
  if (product.careTips.length === 0) return null;

  return (
    <section className="rounded-panel bg-pn-sage-100 p-5 md:p-6">
      <h2 className="pn-card-title">Care tips</h2>
      <ul className="mt-4 space-y-2">
        {product.careTips.map((tip) => (
          <li key={tip} className="flex items-start gap-2.5 text-sm">
            <Sprout className="mt-0.5 size-3.5 shrink-0 text-pn-green-700" aria-hidden />
            <span className="text-muted-foreground">{tip}</span>
          </li>
        ))}
      </ul>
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
      <h2 className="pn-editorial mt-2.5 text-[length:var(--pn-text-h3)] leading-tight text-pn-neutral-0">
        The one-finger test
      </h2>
      <p className="mt-3.5 text-sm text-pn-neutral-0/75">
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
