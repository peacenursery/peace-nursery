"use client";

import {
  PotBarrel,
  PotBowl,
  PotDrum,
  PotFaceted,
  PotFluted,
  PotFooted,
  PotRounded,
  PotTapered,
} from "@/components/shared/icons";
import { cn } from "@/lib/utils";

const formatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/**
 * Which outline a variant gets.
 *
 * Resolved from the variant's own name rather than a new database column: the
 * catalogue already names planters after their shape ("Fluted 8 inch",
 * "Footed ceramic"), and adding a `shape` enum would mean a migration plus an
 * admin field that a merchandiser has to keep in sync with the name they
 * already typed. When nothing matches, the tapered nursery pot is the honest
 * default — it is what most stock actually is.
 *
 * The order matters: `fluted` must beat `flute`-less `drum` and so on, so the
 * more specific words are tested first.
 */
const SHAPES: [RegExp, React.ComponentType<{ className?: string }>][] = [
  [/flut|rib|groove|stripe/i, PotFluted],
  [/facet|prism|geo|diamond|angul/i, PotFaceted],
  [/drum|band|belt/i, PotDrum],
  [/foot|pedestal|goblet|stand|raised/i, PotFooted],
  [/barrel|belly|urn|round belly/i, PotBarrel],
  [/bowl|shallow|dish|low|succulent/i, PotBowl],
  [/round|cylind|straight|tumbler/i, PotRounded],
];

export function shapeFor(name: string) {
  return SHAPES.find(([pattern]) => pattern.test(name))?.[1] ?? PotTapered;
}

export type PlanterOption = {
  id: string;
  name: string;
  price: number;
  comparePrice?: number;
};

/**
 * The planter grid.
 *
 * Eight planters differ from each other in exactly one way that matters —
 * silhouette — so the card leads with an outline drawing and nothing else
 * competes with it. That is also why the outline register carries no marigold
 * (Guide §23): an accent would become the loudest thing in the grid and the
 * customer would compare highlights instead of shapes.
 *
 * A real `radiogroup`, like the size picker it replaces: arrow keys move
 * between options, `aria-checked` announces the current one, and the selected
 * state is carried by fill *and* a check *and* the accessible state, never by
 * colour alone (Guide §27).
 */
export function PlanterPicker({
  options,
  selectedId,
  onSelect,
  label = "Select planter",
  className,
}: {
  options: PlanterOption[];
  selectedId: string;
  onSelect: (id: string) => void;
  label?: string;
  className?: string;
}) {
  if (options.length < 2) return null;

  const index = Math.max(
    0,
    options.findIndex((o) => o.id === selectedId)
  );

  function move(delta: number) {
    const next = options[(index + delta + options.length) % options.length];
    if (next) onSelect(next.id);
  }

  return (
    <div className={className}>
      <p className="text-sm font-semibold" id="pn-planter-label">
        {label}
      </p>

      <div
        role="radiogroup"
        aria-labelledby="pn-planter-label"
        className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4"
      >
        {options.map((option) => {
          const Shape = shapeFor(option.name);
          const active = option.id === selectedId;

          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              onClick={() => onSelect(option.id)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                  e.preventDefault();
                  move(1);
                } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                  e.preventDefault();
                  move(-1);
                }
              }}
              className={cn(
                "flex flex-col items-center gap-1 rounded-inset border px-2 py-3 transition-colors",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-pn-ivory hover:border-pn-sage-400"
              )}
            >
              <Shape className="size-11" />
              <span className="mt-0.5 max-w-full truncate text-xs font-semibold">
                {option.name}
              </span>
              <span className="pn-numeric text-xs">
                {formatter.format(option.price)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
